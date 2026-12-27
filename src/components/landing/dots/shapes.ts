import { Lens, openUp } from './lens';
import { DOTS, ease, GREY, hash, Shape, Spot, stage } from './stage';

export const C = {
  violet: '#7133fd', blue: '#457cff', lav: '#bfb3fd', sun: '#fec41f', red: '#f0443a', ink: '#150c3a', off: GREY,
};
type G = CanvasRenderingContext2D;
export const SLAB = '#dcd4f6';

/** Round cluster around 0,0: 7 dots with one ring, 19 with two, 37 with three. */
export function cluster(rings: number): [number, number][] {
  const p: [number, number][] = [[0, 0]];
  for (let r = 1; r <= rings; r++)
    for (let i = 0; i < r * 6; i++) { const a = (i / (r * 6)) * 6.2832 + r * 0.3; p.push([(Math.cos(a) * r) / (rings + 0.5), (Math.sin(a) * r) / (rings + 0.5)]); }
  return p;
}

export function disc(g: G, x: number, y: number, r: number, c: string) {
  if (r <= 0) return;
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 6.2832);
  g.fill();
}

type Ink = [x: number, y: number, c: string];
const cache = new Map<string, { s: number; pts: Ink[] }>();

/** Turns a 600 by 600 drawing into at most `max` evenly packed landing places. */
function sample(key: string, draw: (g: G) => void, max: number) {
  const id = `${key}-${max}`;
  const had = cache.get(id);
  if (had) return had;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 600;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const none = { s: 10, pts: [] as Ink[] };
  if (!g) return none;
  draw(g);
  const px = g.getImageData(0, 0, 600, 600).data;
  for (let s = 8; s < 40; s += 0.4) {
    const pts: Ink[] = [];
    let row = 0;
    for (let y = s / 2; y < 600 && pts.length <= max; y += s * 0.866, row++)
      for (let x = (row % 2) * (s / 2) + s / 4; x < 600; x += s) {
        const at = (Math.floor(y) * 600 + Math.floor(x)) * 4;
        if (px[at + 3] > 150) pts.push([x, y, `rgb(${px[at]},${px[at + 1]},${px[at + 2]})`]);
      }
    if (pts.length <= max) { const r = { s, pts }; cache.set(id, r); return r; }
  }
  return none;
}

/* ---------- the mark ---------- */

let mark: Path2D[] | null = null;
function markPaths() {
  if (mark) return mark;
  const bar = (x: number, y: number, a: number, b: number, deg: number) => {
    const r = new Path2D();
    r.roundRect(0, 0, a, b, b / 2);
    const p = new Path2D();
    p.addPath(r, new DOMMatrix().translate(x, y - 8).rotate(deg));
    return p;
  };
  const drop = new Path2D();
  drop.arc(300, 439, 40, 0, 7);
  mark = [bar(48, 453.9, 550, 100, -45), bar(82.8, 302.9, 300, 50, -45), bar(375.5, 286.7, 250, 100, 45), drop];
  return mark;
}
const LIGHT = [C.violet, C.blue, C.lav, C.sun];
const LIGHT_UP = ['#8a57ff', '#6d99ff', '#d3cafe', '#ffd661'];
const NIGHT = ['#ffffff', '#7fa4ff', '#a795ff', C.sun];
const NIGHT_UP = ['#e6defF', '#a3bfff', '#c0b3ff', '#ffd661'];

/** Solid bars with a slow band of lighter print; under the pointer they open into dots. */
export function logoShape(w: number, h: number, night = false): Shape {
  const pal = night ? NIGHT : LIGHT;
  const up = night ? NIGHT_UP : LIGHT_UP;
  const { s, pts } = sample(night ? 'logo-n' : 'logo', (g) => markPaths().forEach((p, i) => { g.fillStyle = pal[i]; g.fill(p); }), DOTS);
  const z = Math.min(w / 500, h / 478);
  const ox = w / 2 - 303 * z;
  const oy = h / 2 - 295 * z;
  const lens = new Lens(118, night ? (t) => [300 + Math.cos(t * 0.42) * 170, 300 + Math.sin(t * 0.58) * 150] : undefined);
  return {
    n: pts.length,
    at(k, _t, o) { const p = pts[k]; o.x = ox + p[0] * z; o.y = oy + p[1] * z; o.r = s * z * 0.5; o.c = p[2]; },
    paint(g, t, _since, dt) {
      const paths = markPaths();
      lens.follow(w, h, t, dt, z, ox, oy);
      g.translate(ox, oy);
      g.scale(z, z);
      g.fillStyle = night ? '#1f0a63' : SLAB;
      g.save();
      g.translate(9, 14);
      paths.forEach((p) => g.fill(p));
      g.restore();
      openUp(g, lens, () => paths.forEach((p, i) => {
        g.fillStyle = pal[i];
        g.fill(p);
        g.save();
        g.clip(p);
        g.fillStyle = up[i];
        g.beginPath();
        for (let y = 60, row = 0; y < 560; y += 11.26, row++)
          for (let x = 30 + (row % 2) * 6.5; x < 580; x += 13) {
            const v = 0.5 + 0.5 * Math.sin((x - y) * 0.0075 - t * 0.7);
            const r = v * v * v * 5.4;
            if (r > 0.5) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
          }
        g.fill();
        g.restore();
      }), pts, s);
    },
  };
}

/* ---------- atoms ---------- */

export interface Element { sym: string; name: string; p: number; n: number; shells: number[] }
export const ELEMENTS: Element[] = [
  { sym: 'H', name: 'Hidrogen', p: 1, n: 0, shells: [1] },
  { sym: 'C', name: 'Karbon', p: 6, n: 6, shells: [2, 4] },
  { sym: 'O', name: 'Oksigen', p: 8, n: 8, shells: [2, 6] },
  { sym: 'Na', name: 'Natrium', p: 11, n: 12, shells: [2, 8, 1] },
];
const SPIN = [0.62, 0.42, 0.3, 0.22];
const INKS = {
  p: [C.red, '#b91f16', '#ffb3aa'], n: [C.blue, '#1c49c4', '#bcd1ff'], e: [C.violet, '#4310b8', '#d3c2ff'],
} as const;

/** A flat disc shaded the way print does it: two rows of dark dots below, two light ones above. */
function ball(g: G, x: number, y: number, r: number, [base, dark, light]: readonly [string, string, string]) {
  disc(g, x, y, r, base);
  g.fillStyle = dark;
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const row = i < 7;
    const a = 0.85 + (row ? (i - 3) * 0.3 : (i - 9) * 0.34);
    const q = r * (row ? 0.78 : 0.52);
    const d = r * (row ? 0.105 : 0.07);
    g.moveTo(x + Math.cos(a) * q + d, y + Math.sin(a) * q);
    g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, d, 0, 6.2832);
  }
  g.fill();
  disc(g, x - r * 0.36, y - r * 0.4, r * 0.2, light);
  disc(g, x - r * 0.62, y - r * 0.1, r * 0.09, light);
}

/**
 * Protons, neutrons and electrons are counted, not decorative. The shells lie
 * tilted, so an electron grows as it comes to the front and passes behind the
 * nucleus on the way back. The orbits lean towards the pointer, the nucleus
 * makes room for it, and a press knocks the whole thing apart for a moment.
 */
export function atomShape(w: number, h: number, el: Element): Shape {
  const mass = el.p + el.n;
  const last = el.shells.length;
  const wide = last > 3 ? [186, 244, 300, 356] : [226, 292, 352];
  const z = Math.min(w / (wide[last - 1] * 2 + 40), h / [330, 395, 455, 465][last - 1]);
  let tilt = -0.34;
  let flat = 0.5;
  let rush = 0;
  let extra = 0;
  const nr = Math.min(56, 112 / Math.sqrt(mass));
  const kinds = Array.from({ length: mass }, (_, i) => Math.floor(((i + 1) * el.p) / mass) > Math.floor((i * el.p) / mass));
  const core = kinds.map((proton, i) => {
    const rad = mass === 1 ? 0 : nr * 0.93 * Math.sqrt(i + 0.25);
    return { x: Math.cos(i * 2.39996) * rad, y: Math.sin(i * 2.39996) * rad, proton, dx: 0, dy: 0, vx: 0, vy: 0 };
  });
  const electrons = el.shells.flatMap((count, s) => Array.from({ length: count }, (_, e) => ({ s, a: (e / count) * 6.2832 + s * 0.7 })));
  const spot = (s: number, a: number): [number, number, number] => {
    const cs = Math.cos(tilt);
    const sn = Math.sin(tilt);
    const ex = Math.cos(a) * wide[s];
    const ey = Math.sin(a) * wide[s] * flat;
    return [w / 2 + (ex * cs - ey * sn) * z, h / 2 + (ex * sn + ey * cs) * z, 18 * (1 + Math.sin(a) * 0.26) * z];
  };
  // Where an electron is likely to be: dust, thickest along its shell and never far from it.
  const dust = Array.from({ length: 190 * last }, (_, i) => {
    const off = (hash(i) + hash(i + 3000) + hash(i + 6000) - 1.5) * 34;
    return { s: i % last, a: hash(i + 90) * 6.2832, off, r: 3.2 * (1 - Math.abs(off) / 62) + 0.5, v: 0.05 + hash(i + 40) * 0.08 };
  });
  /** One step of the springs that hold the nucleus together. */
  const spring = (dt: number) => {
    const { x, y, tap } = stage.local;
    const inside = x > 0 && y > 0 && x < w && y < h;
    const px = (x - w / 2) / z;
    const py = (y - h / 2) / z;
    const f = 1 - Math.exp(-dt * 4);
    tilt += ((inside ? -0.34 + (x / w - 0.5) * 0.7 : -0.34) - tilt) * f;
    flat += ((inside ? 0.5 - (y / h - 0.5) * 0.36 : 0.5) - flat) * f;
    if (tap) rush = 7;
    rush *= Math.exp(-dt * 1.6);
    extra += dt * rush;
    const reach = nr * 2.7;
    core.forEach((c, i) => {
      const ax = c.x + c.dx - px;
      const ay = c.y + c.dy - py;
      const d = Math.hypot(ax, ay) || 1;
      const push = inside && d < reach ? (1 - d / reach) ** 2 * 5600 : 0;
      if (tap) { const a = Math.atan2(c.y, c.x || 0.01); const v = 620 + hash(i + 3) * 620; c.vx += Math.cos(a) * v; c.vy += Math.sin(a) * v; }
      c.vx += ((ax / d) * push - c.dx * 74 - c.vx * 11) * dt;
      c.vy += ((ay / d) * push - c.dy * 74 - c.vy * 11) * dt;
      c.dx += c.vx * dt;
      c.dy += c.vy * dt;
    });
  };
  const balls = 700;
  const onE = 280;
  const n = DOTS;
  return {
    n,
    at(k, t, o) {
      if (k < balls) {
        const j = k % mass;
        const f = Math.sqrt((Math.floor(k / mass) + 0.5) / (balls / mass));
        const a = Math.floor(k / mass) * 2.39996;
        o.x = w / 2 + (core[j].x + Math.cos(a) * f * nr * 0.9) * z; o.y = h / 2 + (core[j].y + Math.sin(a) * f * nr * 0.9) * z;
        o.r = Math.min(5.5, (nr * z * 1.5) / Math.sqrt(balls / mass)); o.c = core[j].proton ? C.red : C.blue;
      } else if (k < balls + onE) {
        const e = electrons[(k - balls) % electrons.length];
        const [x, y, r] = spot(e.s, e.a + t * SPIN[e.s]);
        const ring = Math.floor((k - balls) / electrons.length);
        const f = Math.sqrt(Math.min(1, (ring + 0.5) / Math.min(40, onE / electrons.length)));
        const at = ring * 2.39996;
        o.x = x + Math.cos(at) * f * r * 0.8; o.y = y + Math.sin(at) * f * r * 0.8; o.r = r * 0.24; o.c = C.violet;
      } else {
        const s = k % el.shells.length;
        [o.x, o.y] = spot(s, ((k - balls - onE) / (n - balls - onE)) * 6.2832 * 7);
        o.r = 1.4; o.c = '#a996f6';
      }
    },
    paint(g, t, _since, dt) {
      spring(Math.min(dt, 0.034));
      const cx = w / 2;
      const cy = h / 2;
      const cs = Math.cos(tilt);
      const sn = Math.sin(tilt);
      const { x: mx, y: my } = stage.local;
      const clear = 70 * z;
      const grain = (s: number, a: number, off: number, r: number) => {
        const up = Math.sin(a);
        const ex = Math.cos(a) * (wide[s] + off);
        const ey = up * (wide[s] + off) * flat;
        let x = cx + (ex * cs - ey * sn) * z;
        let y = cy + (ex * sn + ey * cs) * z;
        const d = Math.hypot(x - mx, y - my);
        if (d < clear && d > 0) { const q = ((clear - d) / d) * 0.55; x += (x - mx) * q; y += (y - my) * q; }
        const size = Math.max(0.6, r * (1 + up * 0.42) * z);
        g.moveTo(x + size, y);
        g.arc(x, y, size, 0, 6.2832);
      };
      const side = (front: boolean) => {
        g.fillStyle = '#c6baf6';
        g.beginPath();
        dust.forEach((p) => { const a = p.a + t * p.v; if (Math.sin(a) > 0 === front) grain(p.s, a, p.off, p.r); });
        g.fill();
        g.fillStyle = front ? '#8570ee' : '#a596f3';
        g.beginPath();
        el.shells.forEach((_, s) => {
          const per = Math.round(wide[s] * 0.33);
          for (let i = 0; i < per; i++) { const a = (i / per) * 6.2832 + t * 0.05; if (Math.sin(a) > 0 === front) grain(s, a, 0, 2.9); }
        });
        g.fill();
        electrons.forEach((e) => {
          const a = e.a + (t + extra) * SPIN[e.s];
          if (Math.sin(a) > 0 !== front) return;
          const [x, y, r] = spot(e.s, a);
          const step = 13 / wide[e.s];
          for (let q = 12; q > 0; q--) { g.fillStyle = q > 7 ? C.lav : '#8a63fb'; g.beginPath(); grain(e.s, a - q * step - 0.03, 0, 10.5 * (1 - q / 13.5)); g.fill(); }
          disc(g, x + 2.5 * z, y + 6 * z, r, SLAB);
          ball(g, x, y, r, INKS.e);
        });
      };
      side(false);
      const breath = 1 + 0.016 * Math.sin(t * 1.4);
      core.forEach((c) => disc(g, cx + (c.x * breath + c.dx + 5) * z, cy + (c.y * breath + c.dy + 9) * z, nr * z, SLAB));
      for (let i = mass - 1; i >= 0; i--) ball(g, cx + (core[i].x * breath + core[i].dx) * z, cy + (core[i].y * breath + core[i].dy) * z, nr * z, core[i].proton ? INKS.p : INKS.n);
      side(true);
    },
  };
}

/* ---------- things that close into page elements ---------- */

/** Gathers into the first [data-bubble]; the page draws the bubble itself. */
export function bubbleShape(root: HTMLElement): Shape {
  const base = root.getBoundingClientRect();
  const el = root.querySelector<HTMLElement>('[data-bubble]');
  const w = el?.offsetWidth ?? 200;
  const h = el?.offsetHeight ?? 60;
  const b = el?.getBoundingClientRect();
  const left = b ? b.left + b.width / 2 - w / 2 - base.left : base.width / 2 - 100;
  const top = b ? b.top + b.height / 2 - h / 2 - base.top : base.height / 2;
  const cols = Math.ceil(Math.sqrt((DOTS * w) / h));
  const rows = Math.ceil(DOTS / cols);
  return {
    n: DOTS,
    at(k, _t, o) {
      const x = ((k % cols) + 0.5) / cols;
      const y = (Math.floor(k / cols) + 0.5) / rows;
      o.x = left + 6 + x * (w - 12); o.y = top + 5 + y * (h - 10); o.r = 3.2; o.c = '#5b2be0';
    },
  };
}

const sealPath = () => {
  const p = new Path2D();
  for (let i = 0; i <= 240; i++) { const a = (i / 240) * 6.2832; const r = 236 + Math.cos(a * 14) * 15; p.lineTo(300 + r * Math.cos(a), 262 + r * Math.sin(a)); }
  p.closePath();
  return p;
};
function drawSeal(g: G, [rim, tail, face, tick]: string[]) {
  g.fillStyle = tail;
  [-1, 1].forEach((d) => { g.beginPath(); g.moveTo(300 + d * 30, 380); g.lineTo(300 + d * 180, 380); g.lineTo(300 + d * 215, 592); g.lineTo(300 + d * 128, 545); g.lineTo(300 + d * 62, 596); g.fill(); });
  g.fillStyle = rim;
  g.fill(sealPath());
  disc(g, 300, 262, 178, face);
  g.strokeStyle = tick;
  g.lineWidth = 46;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(216, 268); g.lineTo(278, 328); g.lineTo(388, 202); g.stroke();
}

/**
 * The seal on the certificate. Grey until the exam is played, then coloured from
 * the bottom up. The pointer shows its colours early, and a press stamps it again.
 */
export function certificateShape(w: number, h: number, done: boolean): Shape {
  const size = Math.min(w * 0.27, h * 0.44, 210);
  const x = w - size - w * 0.07;
  const y = h - size - h * 0.09;
  const z = size / 600;
  const off = [GREY, '#e6e1f1', '#ffffff', GREY];
  const on = [C.violet, C.lav, '#ffffff', C.blue];
  const { s, pts } = sample('seal', (g) => drawSeal(g, off), DOTS);
  const lit = sample('seal-on', (g) => drawSeal(g, on), DOTS).pts;
  const loose = pts.filter((p) => p[2] !== 'rgb(255,255,255)');
  const bright = lit.filter((p) => p[2] !== 'rgb(255,255,255)');
  const coarse = sample('seal-on', (g) => drawSeal(g, on), 420);
  const grit = coarse.pts.filter((p) => p[2] !== 'rgb(255,255,255)');
  const lens = new Lens(190);
  let stamp = 9;
  return {
    n: loose.length,
    at(k, _t, o) { const p = (done ? bright : loose)[k] ?? loose[k]; o.x = x + p[0] * z; o.y = y + p[1] * z; o.r = s * z * 0.5; o.c = p[2]; },
    paint(g, t, since, dt) {
      const { x: px, y: py, tap } = stage.local;
      if (tap && px > x && py > y && px < x + size && py < y + size) stamp = 0;
      stamp += dt;
      const hit = Math.min(1, stamp / 0.3);
      const big = 1 + 0.34 * (1 - hit) ** 2 - 0.05 * Math.sin(Math.min(1, Math.max(0, stamp - 0.3) / 0.25) * Math.PI);
      const near = px > x - 40 && py > y - 40;
      lens.follow(near ? w : -1e3, near ? h : -1e3, t, dt, z, x, y);
      g.translate(x + size / 2, y + size / 2);
      g.scale(z * big, z * big);
      g.rotate((1 - hit) * -0.16);
      g.translate(-300, -300);
      openUp(g, lens, () => {
        drawSeal(g, off);
        if (!done) return;
        g.save();
        g.beginPath();
        g.rect(0, 600 * (1 - ease(since / 0.9)), 600, 620);
        g.clip();
        drawSeal(g, on);
        g.restore();
      }, grit, coarse.s);
    },
  };
}

/* ---------- figures in the display face ---------- */

const face = () => getComputedStyle(document.querySelector('.ak') ?? document.body).getPropertyValue('--font-ak-d') || 'sans-serif';
/** Sets text centred in a 600 by 600 field. */
function setText(g: G, text: string, font: string) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 520px ${font}`;
  const size = 520 * Math.min(1, 580 / g.measureText(text).width);
  g.font = `900 ${size}px ${font}`;
}
/** Dots sit on the line of the text; an ellipsis is lifted to the middle. */
const low = (text: string) => (text === '…' ? 175 : 312);
function textDots(text: string, max: number, c: string) {
  const font = face();
  return sample(`${text}-${c}-${document.fonts.check(`900 40px ${font}`)}`, (g) => { setText(g, text, font); g.fillStyle = c; g.fillText(text, 300, low(text)); }, max);
}

/** One figure per [data-score], or one answer per [data-cell] when opened. */
export function sheetShape(root: HTMLElement, open: boolean): Shape {
  const base = root.getBoundingClientRect();
  const spots = Array.from(root.querySelectorAll<HTMLElement>(open ? '[data-cell]' : '[data-score]')).map((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height, c: el.dataset.cell || '', right: el.dataset.right === 'true', text: el.dataset.score || '' };
  });
  if (open) {
    const dots = cluster(3);
    return {
      n: spots.length * dots.length,
      at(k, _t, o) {
        const p = spots[Math.floor(k / dots.length)];
        const [x, y] = dots[k % dots.length];
        o.x = p.x + p.w / 2 + x * p.w * 0.45; o.y = p.y + p.h / 2 + y * p.w * 0.45; o.r = p.w * 0.085; o.c = p.c;
      },
      paint(g) {
        g.lineCap = g.lineJoin = 'round';
        spots.forEach((p) => {
          const r = p.w / 2;
          const x = p.x + r;
          const y = p.y + p.h / 2;
          disc(g, x, y, r, p.c);
          g.strokeStyle = p.c === '#fec41f' ? C.ink : '#ffffff';
          g.lineWidth = r * 0.2;
          g.beginPath();
          if (p.right) { g.moveTo(x - r * 0.36, y + r * 0.03); g.lineTo(x - r * 0.1, y + r * 0.29); g.lineTo(x + r * 0.38, y - r * 0.27); }
          else { const q = r * 0.27; g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); }
          g.stroke();
        });
      },
    };
  }
  const font = face();
  const ink = spots[0] ? textDots(spots[0].text, Math.floor(DOTS / spots.length), C.sun) : { s: 1, pts: [] as Ink[] };
  const lenses = spots.map(() => new Lens(105));
  const place = (p: (typeof spots)[number]) => { const z = Math.min(p.w / 600, p.h / 430); return { z, x: p.x + p.w / 2 - 300 * z, y: p.y + p.h / 2 - 300 * z }; };
  return {
    n: ink.pts.length * spots.length,
    at(k, _t, o) {
      const q = place(spots[Math.floor(k / ink.pts.length)]);
      const [x, y] = ink.pts[k % ink.pts.length];
      o.x = q.x + x * q.z; o.y = q.y + y * q.z; o.r = ink.s * q.z * 0.5; o.c = C.sun;
    },
    paint(g, t, _since, dt) {
      spots.forEach((p, n) => {
        const q = place(p);
        lenses[n].follow(base.width, base.height, t, dt, q.z, q.x, q.y);
        g.save();
        g.translate(q.x, q.y);
        g.scale(q.z, q.z);
        setText(g, p.text, font);
        for (let i = 16; i > 0; i -= 2) { g.fillStyle = '#c98400'; g.fillText(p.text, 300 + i * 0.7, 312 + i); }
        openUp(g, lenses[n], () => { g.fillStyle = C.sun; g.fillText(p.text, 300, 312); }, ink.pts, ink.s);
        g.restore();
      });
    },
  };
}

/** Large figures. Grey ones show their colours where they open up; `lit` ones are coloured from the start. */
export function figureShape(w: number, h: number, text: string, lit?: { c: string; edge: string }): Shape {
  const font = face();
  const { s, pts } = textDots(text, text.length > 1 ? DOTS : 620, lit?.c ?? '#c9c1dd');
  const z = Math.min(w / 600, h / (text.length > 1 ? 330 : 480));
  const ox = w / 2 - 300 * z;
  const oy = h / 2 - 300 * z;
  const lens = new Lens(text.length > 1 ? 88 : 125, lit ? undefined : (t) => [300 + Math.sin(t * 0.55) * 250, 300 + Math.cos(t * 0.8) * 50]);
  const parts = [C.violet, C.blue, C.red];
  return {
    n: pts.length,
    at(k, _t, o) { const p = pts[k]; o.x = ox + p[0] * z; o.y = oy + p[1] * z; o.r = s * z * 0.5; o.c = p[2]; },
    paint(g, t, _since, dt) {
      lens.follow(w, h, t, dt, z, ox, oy);
      g.translate(ox, oy);
      g.scale(z, z);
      setText(g, text, font);
      const base = low(text);
      for (let i = 14; i > 0; i -= 2) { g.fillStyle = lit?.edge ?? SLAB; g.fillText(text, 300 + i * 0.6, base + i); }
      openUp(g, lens, () => { g.fillStyle = lit?.c ?? '#c9c1dd'; g.fillText(text, 300, base); }, pts, s,
        lit ? undefined : (i) => parts[Math.min(2, Math.floor((pts[i][0] / 600) * text.length))]);
    },
  };
}

/** The mark fallen apart, or back in one piece. */
export function brokenShape(w: number, h: number, whole: boolean): Shape {
  const base = logoShape(w, h);
  if (whole) return base;
  const pile: Spot[] = Array.from({ length: base.n }, (_, k) => {
    const o: Spot = { x: 0, y: 0, r: 0, c: '' };
    base.at(k, 0, o);
    const a = hash(k + 40);
    const b = hash(k + 910);
    return { x: w * (0.04 + a * 0.92), y: h * 0.93 - b * b * (1 - Math.abs(a - 0.5) * 2) * h * 0.4, r: o.r * 0.95, c: o.c };
  });
  const lens = new Lens(Math.min(w, h) * 0.3);
  return {
    n: base.n,
    at(k, _t, o) { Object.assign(o, pile[k]); },
    paint(g, t, _since, dt) {
      lens.follow(w, h, t, dt);
      pile.forEach((p) => {
        const f = lens.near(p.x, p.y);
        const d = Math.hypot(p.x - lens.x, p.y - lens.y) || 1;
        const out = f * f * lens.r * 0.7;
        disc(g, p.x + ((p.x - lens.x) / d) * out, p.y + ((p.y - lens.y) / d) * out, p.r * (1 + f * 0.35), p.c);
      });
    },
  };
}
