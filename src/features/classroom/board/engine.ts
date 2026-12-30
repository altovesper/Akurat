import { sample, solidLayer, type Drawn } from './draw';
import { shade } from './palette';

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface EngineOptions {
  spec: Drawn;
  color: string;
  /** Size of one dot cell in pixels. */
  cell: number;
  moves: boolean;
  /** Start from the dots of the board on the previous screen. */
  carry: boolean;
  /** Share of the width that already has colour, 0 to 1. */
  fill: number;
  /** Stay dots while the board has no colour. */
  dotsOnly: boolean;
}
interface Change {
  color?: string;
  x?: number;
  y?: number;
  quick?: boolean;
}

let trail: { v: Float32Array<ArrayBufferLike>; C: number; R: number } | null = null;

/** A grid of dots that springs into any shape, then turns solid. */
export class DotEngine {
  private g: CanvasRenderingContext2D;
  private C = 0;
  private R = 0;
  private w = 0;
  private h = 0;
  private now = 0;
  private value: Float32Array<ArrayBufferLike> | null = null;
  private speed: Float32Array = new Float32Array(0);
  private goal: Float32Array = new Float32Array(0);
  private delay: Float32Array = new Float32Array(0);
  private ripples: Array<{ x: number; y: number; t: number }> = [];
  private sweep: { from: string; x: number; y: number; t: number } | null = null;
  private solid = 0;
  private stale = false;
  private previous: Drawn | null = null;
  private layers: Record<string, HTMLCanvasElement> = {};
  private frame = 0;
  private visible = true;
  private resize: ResizeObserver;
  private sight: IntersectionObserver;

  constructor(private canvas: HTMLCanvasElement, public options: EngineOptions) {
    this.g = canvas.getContext('2d')!;
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(canvas);
    this.sight = new IntersectionObserver((e) => {
      this.visible = e[0].isIntersecting;
      this.run();
    });
    this.sight.observe(canvas);
    if (this.live) window.addEventListener('pointerdown', this.press, { passive: true });
    this.measure();
  }

  private get live() {
    return this.options.moves && !reducedMotion();
  }

  private press = (e: PointerEvent) => {
    const box = this.canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    if (x >= 0 && y >= 0 && x <= box.width && y <= box.height && (e.target as Element).closest?.('.cv')) this.ripple(x, y);
  };

  private measure() {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    if (!w || !h || (w === this.w && h === this.h)) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    [this.w, this.h] = [w, h];
    this.canvas.width = w * d;
    this.canvas.height = h * d;
    this.g.setTransform(d, 0, 0, d, 0, 0);
    const first = !this.value;
    const C = (this.C = Math.max(2, Math.round(w / this.options.cell)));
    const R = (this.R = Math.max(2, Math.round(h / this.options.cell)));
    const value = new Float32Array(C * R);
    if (first && this.options.carry && trail && this.options.moves)
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) value[y * C + x] = trail.v[Math.floor((y / R) * trail.R) * trail.C + Math.floor((x / C) * trail.C)] || 0;
    this.value = value;
    this.speed = new Float32Array(C * R);
    this.delay = new Float32Array(C * R);
    this.layers = {};
    this.solid = 0;
    this.goal = sample(this.options.spec, C, R);
    if (!first || !this.live) {
      value.set(this.goal);
      this.solid = 1;
      this.paint();
    } else this.stagger(0, h);
    this.run();
  }

  private stagger(x0: number, y0: number) {
    const far = Math.hypot(this.w, this.h);
    for (let i = 0; i < this.delay.length; i++) {
      const x = (((i % this.C) + 0.5) * this.w) / this.C;
      const y = ((Math.floor(i / this.C) + 0.5) * this.h) / this.R;
      this.delay[i] = this.now + (Math.hypot(x - x0, y - y0) / far) * 0.42;
    }
  }

  change(spec: Drawn, { color, x = this.w / 2, y = this.h / 2, quick }: Change = {}) {
    this.options.spec = spec;
    if (!this.value) {
      if (color) this.options.color = color;
      return;
    }
    this.stale = true;
    this.goal = sample(spec, this.C, this.R);
    if (color && color !== this.options.color) {
      this.sweep = { from: this.options.color, x, y, t: this.now };
      this.options.color = color;
    }
    if (!this.live) {
      this.value.set(this.goal);
      this.sweep = null;
      this.layers = {};
      this.stale = false;
      this.solid = 1;
      this.paint();
      return;
    }
    if (quick) this.delay.fill(0);
    else this.stagger(x, y);
    this.run();
  }

  ripple(x = this.w / 2, y = this.h / 2) {
    if (!this.live) return;
    this.ripples.push({ x, y, t: this.now });
    if (this.ripples.length > 4) this.ripples.shift();
    this.run();
  }

  private run() {
    if (this.frame || !this.live || !this.visible || !this.value) return;
    let last = 0;
    const tick = (ms: number) => {
      const dt = Math.min(0.04, last ? (ms - last) / 1000 : 0.016);
      last = ms;
      this.now += dt;
      const busy = this.step(dt);
      this.paint();
      this.frame = this.canvas.isConnected && this.visible && busy ? requestAnimationFrame(tick) : 0;
    };
    this.frame = requestAnimationFrame(tick);
  }

  private step(dt: number): boolean {
    const v = this.value!;
    let [busy, settled] = [false, true];
    for (let i = 0; i < v.length; i++) {
      if (this.now < this.delay[i]) {
        busy = true;
        settled = false;
        continue;
      }
      this.speed[i] += ((this.goal[i] - v[i]) * 210 - this.speed[i] * 17) * dt;
      v[i] += this.speed[i] * dt;
      const off = Math.abs(this.goal[i] - v[i]);
      if (off > 0.004 || Math.abs(this.speed[i]) > 0.02) busy = true;
      if (off > 0.05) settled = false;
    }
    this.ripples = this.ripples.filter((r) => this.now - r.t < 1.1);
    if (this.ripples.length || this.sweep) busy = true;
    settled = settled && !this.ripples.length && !this.sweep && !this.stale;
    const before = this.solid;
    this.solid = Math.max(0, Math.min(1, before + (settled ? dt / 0.22 : -dt / 0.1)));
    if (this.stale && !this.solid) {
      this.stale = false;
      this.layers = {};
    }
    return busy || this.solid !== before || this.stale;
  }

  private paint() {
    const { g, w, h, C, R, options } = this;
    const v = this.value!;
    const [sx, sy] = [w / C, h / R];
    const s = Math.min(sx, sy);
    const main = shade(options.color);
    let other = null as ReturnType<typeof shade> | null;
    let reach = 0;
    if (this.sweep) {
      const u = (this.now - this.sweep.t) / 0.55;
      if (u >= 1) this.sweep = null;
      else {
        other = shade(this.sweep.from);
        reach = (1 - (1 - u) ** 3) * Math.hypot(w, h);
      }
    }
    g.fillStyle = (other ?? main).ground;
    g.fillRect(0, 0, w, h);
    if (other && this.sweep) {
      g.fillStyle = main.ground;
      g.beginPath();
      g.arc(this.sweep.x, this.sweep.y, reach, 0, 7);
      g.fill();
    }
    const partial = !other && options.fill < 1 && options.color !== 'polos';
    const edge = Math.round(C * options.fill);
    if (partial) {
      other = shade('polos');
      g.fillStyle = other.ground;
      g.fillRect(edge * sx, 0, w, h);
    }
    const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (let y = 0; y < R; y++)
      for (let x = 0; x < C; x++) {
        let [X, Y] = [(x + 0.5) * sx, (y + 0.5) * sy];
        const q = Math.max(0, Math.min(1.25, v[y * C + x]));
        let r = s * (0.115 + q * 0.37);
        for (const o of this.ripples) {
          const [a, b] = [X - o.x, Y - o.y];
          const l = Math.hypot(a, b) || 1;
          const m = l - (this.now - o.t) * 900;
          if (m > -150 && m < 150) {
            const z = Math.cos((m / 150) * 1.57) * (1 - (this.now - o.t) / 1.1);
            X += (a / l) * z * s * 2.6;
            Y += (b / l) * z * s * 2.6;
            r *= 1 - 0.35 * z;
          }
        }
        const old = (this.sweep && other && Math.hypot(X - this.sweep.x, Y - this.sweep.y) > reach) || (partial && x >= edge);
        const path = paths[(old ? 2 : 0) + (q > 0.16 ? 1 : 0)];
        path.moveTo(X + r, Y);
        path.arc(X, Y, r, 0, 6.2832);
      }
    // Pictures stay dots; the picture itself appears on top while someone points at it.
    const solid = options.spec.kind === 'pattern' || options.spec.kind === 'photo' || (options.dotsOnly && options.color === 'polos') ? 0 : this.solid;
    [main.rest, main.lit, other?.rest, other?.lit].forEach((fill, i) => {
      if (!fill) return;
      g.globalAlpha = i % 2 && !(i === 3 && partial) ? 1 - solid : 1;
      g.fillStyle = fill;
      g.fill(paths[i]);
    });
    if (solid) {
      g.globalAlpha = solid;
      const spec = this.stale ? (this.previous ?? options.spec) : options.spec;
      const layer = (this.layers[options.color] ??= solidLayer(spec, C, R, this.canvas.width, this.canvas.height, options.color));
      g.save();
      g.beginPath();
      g.rect(0, 0, partial ? edge * sx : w, h);
      g.clip();
      g.drawImage(layer, 0, 0, w, h);
      g.restore();
    }
    g.globalAlpha = 1;
    if (!this.stale) this.previous = options.spec;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = 1;
    this.resize.disconnect();
    this.sight.disconnect();
    window.removeEventListener('pointerdown', this.press);
    if (this.options.moves && this.value && this.C > 24) trail = { v: this.value, C: this.C, R: this.R };
  }
}
