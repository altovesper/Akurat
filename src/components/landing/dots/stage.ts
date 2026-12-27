/**
 * One set of dots for the whole page. Dots only carry the change: they fly in,
 * take their places, and the finished drawing closes over them. From then on a
 * section is an ordinary, sharp drawing that never moves on its own.
 */
export const DOTS = 1340;

export interface Spot { x: number; y: number; r: number; c: string }
export interface Shape {
  n: number;
  /** Where dot k lands, relative to the element, at time t (seconds). */
  at(k: number, t: number, out: Spot): void;
  /** The finished drawing. `since` counts from the moment it settled or was last refreshed. */
  paint?(g: CanvasRenderingContext2D, t: number, since: number, dt: number): void;
}
type Build = (w: number, h: number) => Shape;
type Change = 'none' | 'calm' | 'fly';
interface Scene {
  el: HTMLElement; build: Build; shape: Shape | null; w: number; h: number; x: number; y: number;
  change: Change; seen: boolean; alpha: number; born: number; old: { shape: Shape; alpha: number } | null;
}

/** Not done yet. */
export const GREY = '#d6d0e6';
const FLY = 0.85;
const SPREAD = 0.3;
/** Extra canvas above and below the screen, so a fast scroll never shows its edge. */
const SPARE = 260;

const rgb = new Map<string, [number, number, number]>();
function parse(c: string): [number, number, number] {
  let v = rgb.get(c);
  if (!v) {
    v = c[0] === '#' ? [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)] : (c.match(/\d+/g)?.map(Number) as [number, number, number]) ?? [0, 0, 0];
    rgb.set(c, v);
  }
  return v;
}
const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };

class Stage {
  private scenes = new Map<string, Scene>();
  private from: Spot[] = [];
  private raf = 0;
  private last = 0;
  private px = -1e4;
  private py = -1e4;
  private still = false;
  private flight: { scene: Scene; start: number } | null = null;
  private home: { shape: Shape; x: number; y: number } | null = null;
  /** Pointer inside the scene being painted; `tap` is true for the one frame after a press. */
  local = { x: -1e4, y: -1e4, tap: false };
  private press: { x: number; y: number } | null = null;

  register(id: string, el: HTMLElement, build: Build) {
    this.scenes.set(id, { el, build, shape: null, w: 0, h: 0, x: 0, y: 0, change: 'none', seen: false, alpha: 0, born: 0, old: null });
    return () => {
      const s = this.scenes.get(id);
      if (s?.el !== el) return;
      if (this.flight?.scene === s) this.flight = null;
      this.scenes.delete(id);
    };
  }

  /** The content behind a shape changed. `calm` lets the drawing animate by itself, without dots. */
  refresh(id: string, how: 'calm' | 'fly' = 'fly') {
    const s = this.scenes.get(id);
    if (s && s.change !== 'fly') s.change = how;
  }

  /** `home` is where the dots rest at first, in screen coordinates. */
  start(canvas: HTMLCanvasElement, home?: { shape: Shape; x: number; y: number }) {
    const g = canvas.getContext('2d');
    const page = (canvas.offsetParent ?? canvas.parentElement) as HTMLElement | null;
    if (!g || !page) return () => undefined;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.still = motion.matches;
    const onMotion = () => { this.still = motion.matches; };
    let w = 0;
    let h = 0;
    let d = 1;
    const size = () => {
      d = Math.min(2, window.devicePixelRatio || 1);
      w = page.clientWidth;
      h = window.innerHeight;
      canvas.width = w * d;
      canvas.height = (h + SPARE * 2) * d;
      canvas.style.height = `${h + SPARE * 2}px`;
    };
    const move = (e: PointerEvent) => { this.px = e.clientX; this.py = e.clientY; };
    const down = (e: PointerEvent) => { move(e); this.press = { x: e.clientX, y: e.clientY }; };
    const lift = (e: PointerEvent) => { if (e.pointerType !== 'mouse') leave(); };
    const leave = () => { this.px = this.py = -1e4; };
    size();
    this.home = home ? { ...home, y: home.y - page.getBoundingClientRect().top } : null;
    this.flight = null;
    this.last = 0;
    motion.addEventListener('change', onMotion);
    const fit = new ResizeObserver(() => { if (page.clientWidth !== w || window.innerHeight !== h) size(); });
    fit.observe(page);
    window.addEventListener('resize', size);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);
    document.documentElement.addEventListener('pointerleave', leave);
    const loop = (ms: number) => {
      // The canvas rides along with the page, so the drawing cannot lag behind the text while scrolling.
      const top = Math.round(-page.getBoundingClientRect().top) - SPARE;
      canvas.style.transform = `translate3d(0, ${top}px, 0)`;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h + SPARE * 2);
      g.translate(0, -top);
      this.frame(g, ms, w, h, page);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(this.raf);
      motion.removeEventListener('change', onMotion);
      fit.disconnect();
      window.removeEventListener('resize', size);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', lift);
      window.removeEventListener('pointercancel', lift);
      document.documentElement.removeEventListener('pointerleave', leave);
      this.scenes.forEach((s) => { s.seen = false; s.alpha = 0; s.shape = null; });
    };
  }

  private leave(from: { shape: Shape; x: number; y: number } | null, t: number, w: number, h: number, top: number) {
    this.from = Array.from({ length: DOTS }, (_, i) => {
      const o: Spot = { x: w / 2, y: top + h / 2, r: 0, c: '#bfb3fd' };
      if (!from?.shape.n) return { ...o, x: hash(i) * w, y: top + hash(i + 9000) * h };
      from.shape.at(Math.floor((i * from.shape.n) / DOTS), t, o);
      o.x += from.x;
      o.y = Math.min(top + h * 1.35, Math.max(top - h * 0.35, o.y + from.y));
      return o;
    });
  }

  private frame(g: CanvasRenderingContext2D, ms: number, w: number, h: number, page: HTMLElement) {
    const base = page.getBoundingClientRect();
    const dt = Math.min(0.05, this.last ? (ms - this.last) / 1000 : 0.016);
    this.last = ms;
    const t = this.still ? 1.2 : ms / 1000;
    const near: Scene[] = [];
    let next: Scene | null = null;
    let best = Infinity;
    this.scenes.forEach((s) => {
      const b = s.el.getBoundingClientRect();
      if (!b.width || b.bottom < -SPARE || b.top > h + SPARE) { if (this.flight?.scene === s) { this.flight = null; s.alpha = 1; } return; }
      near.push(s);
      s.x = b.left - base.left;
      s.y = b.top - base.top;
      const grown = Math.abs(s.w - b.width) > 1 || Math.abs(s.h - b.height) > 1;
      if (!s.shape || grown || (s.change !== 'none' && (!s.seen || s.change === 'calm' || this.still))) {
        s.w = b.width; s.h = b.height; s.shape = s.build(b.width, b.height);
        if (s.change === 'calm') s.born = ms;
        if (!s.seen || s.change !== 'fly' || this.still) s.change = 'none';
      }
      if (s.seen && s.change === 'none') return;
      const shown = Math.min(b.bottom, h) - Math.max(b.top, 0);
      const gap = Math.abs(b.top + b.height / 2 - h / 2);
      if (shown > Math.min(b.height, h) * 0.34 && gap < best) { best = gap; next = s; }
    });

    const go = next as Scene | null;
    if (go && this.still) { go.seen = true; go.alpha = 1; go.born = ms - 1e5; }
    else if (go && (!this.flight || this.flight.scene === go || ms - this.flight.start > 700) && (!go.seen || go.change === 'fly')) {
      if (this.flight && this.flight.scene !== go) this.flight.scene.alpha = Math.max(this.flight.scene.alpha, 0.01);
      const again = go.seen && go.shape;
      this.leave(again && go.shape ? { shape: go.shape, x: go.x, y: go.y } : this.home, t, w, h, -base.top);
      if (again && go.shape) go.old = { shape: go.shape, alpha: go.alpha };
      if (go.change === 'fly') go.shape = go.build(go.w, go.h);
      go.change = 'none';
      go.seen = true;
      go.alpha = 0;
      go.born = ms + (FLY + SPREAD * 0.5) * 1000;
      this.flight = { scene: go, start: ms };
    }

    near.forEach((s) => {
      if (!s.seen || !s.shape) return;
      if (this.flight?.scene !== s || ms >= s.born) s.alpha = Math.min(1, s.alpha + dt / 0.26);
      this.local.x = this.px - base.left - s.x;
      this.local.y = this.py - base.top - s.y;
      const hit = this.press && { x: this.press.x - base.left - s.x, y: this.press.y - base.top - s.y };
      this.local.tap = !!hit && hit.x > 0 && hit.y > 0 && hit.x < s.w && hit.y < s.h;
      if (this.local.tap && hit) { this.local.x = hit.x; this.local.y = hit.y; }
      const draw = (shape: Shape, alpha: number, since: number) => {
        if (!shape.paint || alpha <= 0) return;
        g.save();
        g.translate(s.x, s.y);
        g.globalAlpha = smooth(alpha);
        shape.paint(g, t, since, dt);
        g.restore();
      };
      if (s.old) { s.old.alpha -= dt / 0.2; if (s.old.alpha <= 0) s.old = null; else draw(s.old.shape, s.old.alpha, 99); }
      draw(s.shape, s.alpha, this.still ? 99 : Math.max(0, (ms - s.born) / 1000));
    });

    this.press = null;

    const f = this.flight;
    if (!f?.scene.shape) return;
    const { shape, x: ox, y: oy, alpha } = f.scene;
    this.home = { shape, x: ox, y: oy };
    if (alpha >= 1) { this.flight = null; return; }
    const age = (ms - f.start) / 1000;
    const o: Spot = { x: 0, y: 0, r: 0, c: '' };
    g.save();
    g.globalAlpha = 1 - smooth(alpha);
    for (let i = 0; i < DOTS && shape.n; i++) {
      const a = this.from[i];
      const k = Math.floor((i * shape.n) / DOTS);
      shape.at(k, t, o);
      const late = hash(i + 77);
      const e = ease((age - late * SPREAD) / FLY);
      const tx = o.x + ox;
      const ty = o.y + oy;
      const bow = Math.sin(e * Math.PI) * (hash(i + 500) - 0.5) * 0.22;
      const x = a.x + (tx - a.x) * e - (ty - a.y) * bow;
      const y = a.y + (ty - a.y) * e + (tx - a.x) * bow;
      const r = a.r + (o.r - a.r) * e;
      if (r < 0.2) continue;
      const p = parse(a.c);
      const q = parse(o.c);
      g.fillStyle = `rgb(${Math.round(p[0] + (q[0] - p[0]) * e)},${Math.round(p[1] + (q[1] - p[1]) * e)},${Math.round(p[2] + (q[2] - p[2]) * e)})`;
      g.beginPath();
      g.arc(x, y, r, 0, 6.2832);
      g.fill();
    }
    g.restore();
  }
}

export function ease(v: number) {
  const x = Math.min(1, Math.max(0, v));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

export function hash(i: number) {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

export const stage = new Stage();
