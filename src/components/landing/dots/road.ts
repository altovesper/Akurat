import { rankOf } from '../route-demo';
import { Lens } from './lens';
import { C, cluster, disc, SLAB } from './shapes';
import { DOTS, ease, GREY, Shape } from './stage';

export interface Stop { x: number; y: number; r: number }
interface Edge { from: number; to: number; right: boolean }

/**
 * Stops 0 to 11: the start, two after question one, four after question two,
 * five predikat. Every way through the exam is one of these fourteen edges.
 */
const stop = (a: boolean[]) => {
  if (a.length === 0) return 0;
  if (a.length === 1) return a[0] ? 1 : 2;
  if (a.length === 2) return a[0] ? (a[1] ? 3 : 4) : a[1] ? 5 : 6;
  return 11 - rankOf(a);
};
const EDGES: Edge[] = [];
const grow = (a: boolean[]) => {
  if (a.length === 3) return;
  [true, false].forEach((right) => { EDGES.push({ from: stop(a), to: stop([...a, right]), right }); grow([...a, right]); });
};
grow([]);

const Y = [0.5, 0.27, 0.73, 0.15, 0.39, 0.61, 0.85, 0.07, 0.285, 0.5, 0.715, 0.93];

export function stops(w: number, h: number): Stop[] {
  const small = w < 560;
  const r = Math.min(w * (small ? 0.052 : 0.045), h * 0.06);
  const xs = small ? [0.06, 0.28, 0.5, 0.71] : [0.05, 0.31, 0.57, 0.81];
  return Y.map((y, i) => ({ x: w * xs[i === 0 ? 0 : i < 3 ? 1 : i < 7 ? 2 : 3], y: h * y, r: i > 6 ? r * 1.06 : r }));
}

function along(a: Stop, b: Stop, f: number): [number, number] {
  const e = 1 - f;
  const m = (a.x + b.x) / 2;
  return [e * e * e * a.x + 3 * e * f * m + f * f * f * b.x, (e * e * e + 3 * e * e * f) * a.y + (3 * e * f * f + f * f * f) * b.y];
}

type G = CanvasRenderingContext2D;
type Point = { x: number; y: number; r: number };
const BLEND = [GREY, '#c0b4f1', '#a48df7', '#875ffa', C.violet];
/** Waiting dots. Near the pointer they step aside, swell and show a little colour. */
function speckle(g: G, pts: Point[], lens?: Lens) {
  const bands: [number, number, number][][] = BLEND.map(() => []);
  pts.forEach((p) => {
    const f = lens?.near(p.x, p.y) ?? 0;
    if (!f || !lens) { bands[0].push([p.x, p.y, p.r]); return; }
    const d = Math.hypot(p.x - lens.x, p.y - lens.y) || 1;
    const out = (f * f * lens.r * 0.32) / d;
    bands[Math.round(Math.sqrt(f) * (BLEND.length - 1))].push([p.x + (p.x - lens.x) * out, p.y + (p.y - lens.y) * out, p.r * (1 + f * 0.75)]);
  });
  bands.forEach((band, i) => {
    if (!band.length) return;
    g.fillStyle = BLEND[i];
    g.beginPath();
    band.forEach(([x, y, r]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); });
    g.fill();
  });
}
function halo(g: G, x: number, y: number, r: number, thick: number) {
  g.strokeStyle = C.sun;
  g.lineWidth = thick;
  g.beginPath();
  g.arc(x, y, r, 0, 6.2832);
  g.stroke();
}

/** Grey dots where nobody has been, solid colour where the answers have led. */
export function roadShape(w: number, h: number, answers: boolean[]): Shape {
  const at = stops(w, h);
  const visited = [0, 1, 2, 3].filter((i) => i <= answers.length).map((i) => stop(answers.slice(0, i)));
  const taken = answers.map((_, i) => EDGES.findIndex((e) => e.from === visited[i] && e.to === visited[i + 1] && e.right === answers[i]));
  const lane = at[0].r * 0.25;
  const strips = EDGES.map((e) => {
    const a = at[e.from];
    const b = at[e.to];
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(4, Math.round((span - a.r - b.r) / (lane * 1.5)));
    const edge = a.r * 1.2;
    return Array.from({ length: steps }, (_, i) => {
      const [x, y] = along(a, b, (edge + ((i + 0.5) / steps) * (span - edge * 2)) / span);
      return { x, y, r: lane * 0.42 };
    });
  });
  const nodes = at.map((s) => cluster(2).map(([x, y]) => ({ x: s.x + x * s.r * 0.94, y: s.y + y * s.r * 0.94, r: s.r * 0.125 })));
  const all = [...strips.flat(), ...nodes.flat()];
  const now = answers.length;
  const lens = new Lens(Math.min(w, h) * 0.2);
  const line = (g: G, i: number, head: number) => {
    const e = EDGES[taken[i]];
    g.strokeStyle = e.right ? C.blue : C.red;
    g.lineWidth = lane * 2.3;
    g.lineCap = 'butt';
    g.beginPath();
    for (let q = 0; q <= 36; q++) { const [x, y] = along(at[e.from], at[e.to], (q / 36) * head); if (q) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  };
  return {
    n: Math.min(DOTS, all.length),
    at(k, _t, o) { Object.assign(o, all[k]); o.c = GREY; },
    paint(g, t, since, dt) {
      lens.follow(w, h, t, dt);
      const head = now ? ease(since / 1.1) : 1;
      const pop = now ? ease((since - 0.85) / 0.4) : 1;
      strips.forEach((s, i) => speckle(g, taken.includes(i) && taken[now - 1] !== i ? [] : s, lens));
      nodes.forEach((s, i) => { if (!visited.includes(i) || (i === visited[now] && pop < 1)) speckle(g, s, lens); });
      taken.forEach((_, i) => line(g, i, i === now - 1 ? head : 1));
      visited.forEach((v, i) => {
        const s = at[v];
        const q = (i === now ? pop : 1) * (1 + lens.near(s.x, s.y) * 0.16);
        disc(g, s.x + s.r * 0.07 * q, s.y + s.r * 0.13 * q, s.r * q, SLAB);
        disc(g, s.x, s.y, s.r * q, C.violet);
        disc(g, s.x - s.r * 0.3, s.y - s.r * 0.32, s.r * 0.16 * q, '#b89aff');
      });
      const e = EDGES[taken[now - 1]];
      const to = at[visited[now]];
      const [x, y] = now ? along(at[e.from], to, head) : [to.x, to.y];
      halo(g, x, y, to.r * (1.32 + 0.035 * Math.sin(t * 2.2)), to.r * 0.15);
    },
  };
}

/* ---------- the real exam: 36 questions and two breaks on one line ---------- */

export interface Track { beads: Stop[]; rests: { x: number; y: number; from: Stop; to: Stop }[]; small: boolean }
export const LAST = 39;
export const REST = 13;

export function track(w: number, h: number): Track {
  const small = w < 760;
  const beads: Stop[] = [];
  if (small) {
    const pitch = w / 12;
    for (let s = 0; s < 3; s++) for (let i = 0; i < 12; i++) beads.push({ x: pitch * (i + 0.5), y: h * (0.12 + s * 0.38), r: pitch * 0.4 });
  } else {
    const gap = w * 0.115;
    const pitch = Math.min((w - gap * 2) / 18, h * 0.15);
    const free = (w - pitch * 18) / 2;
    const low = h - pitch * 1.5;
    const rise = (low - pitch * 0.5) / 2;
    for (let s = 0; s < 3; s++) for (let i = 0; i < 12; i++) beads.push({ x: s * (pitch * 6 + free) + pitch * ((i % 6) + 0.5), y: low - s * rise + (i > 5 ? pitch : 0), r: pitch * 0.4 });
  }
  const rests = [0, 1].map((s) => {
    const from = beads[s * 12 + 11];
    const to = beads[s * 12 + 12];
    return { from, to, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  });
  return { beads, rests, small };
}

/** Moves a list of values towards their goals at the same pace on every screen. */
function chase(now: number[], goal: (i: number) => number, dt: number, pace: number) {
  const f = 1 - Math.exp(-dt * pace);
  now.forEach((v, i) => { const d = goal(i) - v; now[i] = Math.abs(d) < 0.002 ? goal(i) : v + d * f; });
}

export function trackShape(w: number, h: number, pos: () => number): Shape {
  const { beads, rests } = track(w, h);
  const links = rests.map(({ from, to }) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const cut = (from.r * 1.6) / len;
    const steps = Math.max(6, Math.round((len * (1 - 2 * cut)) / (from.r * 0.62)));
    const on = (f: number): [number, number] => { const u = cut + f * (1 - 2 * cut); return [from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u]; };
    return { on, dots: Array.from({ length: steps }, (_, i) => { const [x, y] = on(i / (steps - 1)); return { x, y, r: from.r * 0.13 }; }) };
  });
  const soft = beads.map((b) => cluster(1).map(([x, y]) => ({ x: b.x + x * b.r * 0.92, y: b.y + y * b.r * 0.92, r: b.r * 0.19 })));
  const all = [...soft.flat(), ...links.flatMap((l) => l.dots)];
  /** Position 0 is the waiting room, 13 and 26 the breaks, 39 the result. */
  const slot = (i: number) => i + 1 + Math.floor(i / 12);
  const spot = (p: number): [number, number] => {
    if (p === REST || p === REST * 2) return links[p / REST - 1].on(0.5);
    const b = p >= LAST ? beads[35] : p > 0 ? beads[p - 1 - Math.floor((p - 1) / REST)] : beads[0];
    return [b.x, b.y];
  };
  const full = beads.map((_, i) => (slot(i) <= pos() ? 1 : 0));
  const pour = [0, 0];
  const ring = spot(pos());
  const lens = new Lens(beads[0].r * 5);
  return {
    n: Math.min(DOTS, all.length),
    at(k, _t, o) { Object.assign(o, all[k]); o.c = GREY; },
    paint(g, t, _since, dt) {
      lens.follow(w, h, t, dt);
      const p = pos();
      chase(full, (i) => (slot(i) <= p ? 1 : 0), dt, 11);
      chase(pour, (i) => (p > REST * (i + 1) ? 1 : p === REST * (i + 1) ? 0.62 : 0), dt, 3.4);
      const goal = spot(p);
      chase(ring, (i) => goal[i], dt, 12);
      soft.forEach((s, i) => { if (full[i] < 0.98) speckle(g, s, lens); });
      links.forEach((l, i) => {
        speckle(g, l.dots, lens);
        if (pour[i] < 0.01) return;
        g.strokeStyle = C.sun;
        g.lineWidth = beads[0].r * 0.36;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(...l.on(0));
        g.lineTo(...l.on(pour[i]));
        g.stroke();
      });
      const size = beads.map((b, i) => b.r * full[i] * (1 + lens.near(b.x, b.y) * 0.17));
      beads.forEach((b, i) => { disc(g, b.x + b.r * 0.08, b.y + b.r * 0.15, size[i], SLAB); });
      beads.forEach((b, i) => {
        disc(g, b.x, b.y, size[i], C.violet);
        disc(g, b.x - size[i] * 0.3, b.y - size[i] * 0.32, size[i] * 0.16, '#b89aff');
      });
      if (p > 0) halo(g, ring[0], ring[1], beads[0].r * 1.34, beads[0].r * 0.17);
    },
  };
}

/* ---------- tokens: a hundred coins ---------- */

export function coinGrid(w: number, h: number) {
  const cols = w / h > 1.5 ? 20 : 10;
  const rows = 100 / cols;
  const pitch = Math.min(w / cols, h / rows);
  const left = (w - pitch * cols) / 2;
  const top = (h - pitch * rows) / 2;
  return {
    pitch,
    coins: Array.from({ length: 100 }, (_, i) => ({ x: left + pitch * ((i % cols) + 0.5), y: top + pitch * (Math.floor(i / cols) + 0.5) })),
    /** How many coins lie up to this point, row by row. */
    upTo: (x: number, y: number) => {
      const c = Math.min(cols - 1, Math.max(0, Math.floor((x - left) / pitch)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor((y - top) / pitch)));
      return r * cols + c + 1;
    },
  };
}

/** Coins turn over as the pointer passes. */
export function coinShape(w: number, h: number, count: () => number): Shape {
  const { pitch, coins } = coinGrid(w, h);
  const r = pitch * 0.41;
  const soft = coins.map((b) => cluster(1).map(([x, y]) => ({ x: b.x + x * r * 0.92, y: b.y + y * r * 0.92, r: r * 0.17 })));
  const all = soft.flat();
  const full = coins.map((_, i) => (i < count() ? 1 : 0));
  const turn = coins.map(() => 0);
  const lens = new Lens(pitch * 2.1);
  const oval = (g: G, x: number, y: number, rx: number, ry: number, c: string) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.2832); g.fill(); };
  return {
    n: all.length,
    at(k, _t, o) { Object.assign(o, all[k]); o.c = Math.floor(k / 7) < count() ? C.sun : GREY; },
    paint(g, t, _since, dt) {
      const n = count();
      lens.follow(w, h, t, dt);
      chase(full, (i) => (i < n ? 1 : 0), dt, 12);
      chase(turn, (i) => (lens.near(coins[i].x, coins[i].y) > 0.45 ? 1 : 0), dt, 6);
      soft.forEach((s, i) => { if (full[i] < 0.98) speckle(g, s, lens); });
      const face = turn.map((v) => Math.max(0.1, Math.abs(Math.cos(v * Math.PI))));
      coins.forEach((b, i) => { if (full[i] > 0.02) oval(g, b.x + r * 0.07, b.y + r * 0.16, r * full[i] * face[i], r * full[i], '#c98400'); });
      coins.forEach((b, i) => {
        if (full[i] < 0.02) return;
        oval(g, b.x, b.y, r * full[i] * face[i], r * full[i], C.sun);
        g.strokeStyle = '#e8a600';
        g.lineWidth = r * 0.1;
        g.beginPath();
        g.ellipse(b.x, b.y, r * 0.66 * full[i] * face[i], r * 0.66 * full[i], 0, 0, 6.2832);
        g.stroke();
      });
    },
  };
}
