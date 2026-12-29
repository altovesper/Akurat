import type { BoardSpec } from '../types';
import { readExpression, splitScript } from './chemistry';
import { shade } from './palette';

/** Pixels per dot on the scratch canvas that samples a shape. */
const Q = 5;
export type Drawn = BoardSpec & { image?: HTMLImageElement | HTMLCanvasElement };
/** `all` samples the shape, `faint` and `lit` draw its two halves smoothly. */
type Part = 'all' | 'faint' | 'lit';

export const seeded = (seed: string) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
};
const font = (size: number) => `900 ${size}px Nunito`;

function drawText(g: CanvasRenderingContext2D, text: string, W: number, H: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;
  type Line = Array<[string, number]>;
  const width = (line: Line, n: number) =>
    line.reduce((s, [c, d]) => {
      g.font = font(d ? n * 0.72 : n);
      return s + g.measureText(c).width;
    }, 0);
  const sign = /^[=+\-−×÷:→*]$/;
  let best: { size: number; lines: Line[]; score: number } | null = null;
  const attempt = (rows: string[][]) => {
    const lines = rows.map((row) => row.flatMap((word, i): Line => [...(i ? ([[' ', 0]] as Line) : []), ...splitScript(word)]));
    const widest = Math.max(...lines.map((l) => width(l, 100)));
    const size = Math.min(((W * 0.9) / widest) * 100, (H * 0.86) / (rows.length * 0.86));
    const score = size * (rows.length > 1 && words.some((w) => sign.test(w)) ? 0.45 : 1) * (rows.some((r, i) => i && sign.test(r[0])) ? 0.3 : 1);
    if (!best || score > best.score) best = { size, lines, score };
  };
  const split = (done: string[][], left: number) => {
    const from = done.flat().length;
    if (left === 1) {
      attempt([...done, words.slice(from)]);
      return;
    }
    for (let end = from + 1; end <= words.length - left + 1; end++) split([...done, words.slice(from, end)], left - 1);
  };
  for (let rows = 1; rows <= Math.min(3, words.length); rows++) split([], rows);
  const { lines } = best!;
  let { size } = best!;
  // Centre what is really drawn, so letters with a tail (g, j, p) are not cut off.
  const ink = (line: Line, side: 'actualBoundingBoxAscent' | 'actualBoundingBoxDescent') => {
    g.font = font(100);
    return Math.max(...line.map(([c, d]) => (d ? 0 : g.measureText(c)[side]))) / 100;
  };
  const tail = Math.max(0, ink(lines[lines.length - 1], 'actualBoundingBoxDescent') - 0.03);
  size = Math.min(size, (H * 0.92) / ((lines.length - 1) * 0.86 + 0.72 + tail));
  g.textBaseline = 'alphabetic';
  lines.forEach((line, i) => {
    let x = (W - width(line, size)) / 2;
    const y = H / 2 + (i - (lines.length - 1) / 2) * size * 0.86 + size * (0.35 - tail / 2);
    line.forEach(([c, d]) => {
      g.font = font(d ? size * 0.72 : size);
      g.fillText(c, x, y + (d < 0 ? size * 0.18 : d > 0 ? -size * 0.28 : 0));
      x += g.measureText(c).width;
    });
  });
}

/** Draws the shape in white. Returns false for patterns, which only exist as dots. */
function draw(g: CanvasRenderingContext2D, spec: Drawn, C: number, R: number, part: Part): boolean {
  const [W, H] = [C * Q, R * Q];
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  switch (spec.kind) {
    case 'text':
      if (part !== 'faint') drawText(g, spec.text, W, H);
      return true;
    case 'graph': {
      const f = readExpression(spec.formula);
      const [mx, my, spanX] = [((C >> 1) + 0.5) * Q, ((R >> 1) + 0.5) * Q, 4];
      const spanY = (spanX * H) / W;
      if (part !== 'lit') {
        g.globalAlpha = part === 'all' ? 0.42 : 1;
        g.lineWidth = Q * (part === 'all' ? 0.8 : 0.35);
        g.beginPath();
        g.moveTo(0, my);
        g.lineTo(W, my);
        g.moveTo(mx, 0);
        g.lineTo(mx, H);
        g.stroke();
        g.globalAlpha = 1;
      }
      if (f && part !== 'faint') {
        g.lineWidth = Q * 2.5;
        g.beginPath();
        let down = false;
        for (let i = 0; i <= W; i += 2) {
          const y = H / 2 - ((f.at(((i / W) * 2 - 1) * spanX, spec.a ?? 1) / spanY) * H) / 2;
          if (!Number.isFinite(y) || y < -H || y > 2 * H) {
            down = false;
            continue;
          }
          if (down) g.lineTo(i, y);
          else g.moveTo(i, y);
          down = true;
        }
        g.stroke();
      }
      return true;
    }
    case 'count': {
      const total = Math.max(1, Math.min(60, spec.total));
      let [columns, size] = [1, 0];
      for (let c = 1; c <= total; c++) {
        const s = Math.min(W / c, H / Math.ceil(total / c));
        if (s > size) [size, columns] = [s, c];
      }
      const rows = Math.ceil(total / columns);
      for (let i = 0; i < total; i++) {
        g.beginPath();
        g.arc(W / 2 + ((i % columns) - (columns - 1) / 2) * size, H / 2 + (Math.floor(i / columns) - (rows - 1) / 2) * size, size * 0.4, 0, 7);
        if (i < spec.lit) {
          if (part !== 'faint') g.fill();
        } else if (part !== 'lit') {
          g.globalAlpha = part === 'all' ? 0.45 : 1;
          g.lineWidth = Q * 0.9;
          g.stroke();
          g.globalAlpha = 1;
        }
      }
      return true;
    }
    case 'code': {
      const columns = spec.columns ?? 6;
      const [cw, ch] = [(W * 0.94) / columns, H / (6 / columns)];
      const size = Math.min(cw * 1.02, ch * 0.9);
      g.textAlign = 'center';
      g.font = font(size);
      for (let i = 0; i < 6; i++) {
        const [x, y, c] = [W * 0.03 + ((i % columns) + 0.5) * cw, (Math.floor(i / columns) + 0.5) * ch, spec.typed[i]];
        if (c) {
          if (part !== 'faint') g.fillText(c, x, y + size * 0.35);
        } else if (part === 'all' || (i === spec.typed.length) === (part === 'lit')) {
          g.globalAlpha = part !== 'all' ? 1 : i === spec.typed.length ? 0.95 : 0.34;
          g.fillRect(x - cw * 0.3, y + size * 0.35 - Q * 2, cw * 0.6, Q * 2);
          g.globalAlpha = 1;
        }
      }
      g.textAlign = 'left';
      return true;
    }
    case 'photo': {
      const image = spec.image;
      if (image?.width) {
        const k = Math.max(W / image.width, H / image.height);
        g.drawImage(image, (W - image.width * k) / 2, (H - image.height * k) / 2, image.width * k, image.height * k);
      }
      return true;
    }
    default:
      return false;
  }
}

let scratch: CanvasRenderingContext2D | null = null;
const scratchContext = () => (scratch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!);

function pattern(seed: string, C: number, R: number): Float32Array {
  const out = new Float32Array(C * R);
  const r = seeded(seed || 'akurat');
  const [kind, f, s, cx, cy, m] = [Math.floor(r() * 4), 0.16 + r() * 0.16, r() * 6.28, C * (0.2 + r() * 0.6), R * (0.2 + r() * 0.6), r() < 0.5 ? 1 : -1];
  for (let y = 0; y < R; y++)
    for (let x = 0; x < C; x++) {
      const q =
        kind === 0 ? Math.sin(Math.hypot(x - cx, y - cy) * f * 1.5 + s)
        : kind === 1 ? Math.sin((x + m * y) * f * 1.3 + s)
        : kind === 2 ? Math.sin(x * f * 1.2 + s + Math.sin(y * f * 0.9) * 1.9)
        : Math.sin(x * f * 1.6 + s) * Math.sin(y * f * 1.6);
      out[y * C + x] = Math.max(0, q) ** 0.8 * 0.95;
    }
  return out;
}

/** Dot sizes for a picture. On a plain background only what stands in front of it becomes dots. */
function halftone(data: Uint8ClampedArray, W: number, C: number, R: number, invert: boolean): Float32Array {
  const cells = Array.from({ length: C * R }, (_, n) => {
    const c = [0, 0, 0];
    for (let j = 0; j < Q; j++)
      for (let i = 0; i < Q; i++) {
        const o = ((Math.floor(n / C) * Q + j) * W + (n % C) * Q + i) * 4;
        for (let k = 0; k < 3; k++) c[k] += data[o + k] / (Q * Q * 255);
      }
    return c;
  });
  const light = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const edge = [cells[0], cells[C - 1], cells[Math.floor(C / 2)]];
  const plain = edge.every((c) => far(c, edge[0]) < 0.12);
  const lights = cells.map(light);
  const [low, high] = [Math.min(...lights), Math.max(...lights)];
  return Float32Array.from(cells, (c, i) => {
    const level = (lights[i] - low) / (high - low || 1);
    if (invert) return 1 - level;
    if (!plain) return level;
    const apart = Math.min(1, Math.max(0, far(c, edge[0]) - 0.16) * 2.2);
    // Shadows on the background are darker than it, never brighter.
    return lights[i] < light(edge[0]) - 0.02 && Math.max(...c) < Math.max(...edge[0]) ? 0 : apart * (0.4 + 0.6 * level);
  });
}

/** How bright every dot of the grid should be, 0 to 1. */
export function sample(spec: Drawn, C: number, R: number): Float32Array {
  const out = new Float32Array(C * R);
  if (C < 2 || R < 2) return out;
  if (spec.kind === 'pattern') return pattern(spec.seed, C, R);
  const [W, H, g] = [C * Q, R * Q, scratchContext()];
  g.canvas.width = W;
  g.canvas.height = H;
  draw(g, spec, C, R, 'all');
  const data = g.getImageData(0, 0, W, H).data;
  if (spec.kind === 'photo') return halftone(data, W, C, R, !!spec.invert);
  for (let y = 0; y < R; y++)
    for (let x = 0; x < C; x++) {
      let sum = 0;
      for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) sum += data[((y * Q + j) * W + x * Q + i) * 4 + 3];
      out[y * C + x] = sum / (Q * Q * 255);
    }
  return out;
}

/** The smooth, solid version that fades in once every dot has arrived. */
export function solidLayer(spec: Drawn, C: number, R: number, w: number, h: number, color: string): HTMLCanvasElement {
  const tone = shade(color);
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  const canvas = make();
  const g = canvas.getContext('2d')!;
  const pale = color.endsWith('-m');
  if (spec.kind === 'photo') {
    g.setTransform(w / (C * Q), 0, 0, h / (R * Q), 0, 0);
    if (color === 'polos') g.filter = 'grayscale(1) opacity(.42)';
    else if (pale) g.filter = 'opacity(.45)';
    draw(g, spec, C, R, 'all');
    return canvas;
  }
  const stamp = (part: Part, fill: string) => {
    const layer = make();
    const q = layer.getContext('2d')!;
    q.setTransform(w / (C * Q), 0, 0, h / (R * Q), 0, 0);
    draw(q, spec, C, R, part);
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.globalAlpha = 1;
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = fill;
    q.fillRect(0, 0, w, h);
    return layer;
  };
  g.drawImage(stamp('faint', tone.faint), 0, 0);
  if (spec.kind !== 'graph') {
    const edge = stamp('lit', `color-mix(in oklab, ${tone.lit}, #0c0236 ${color === 'polos' || pale ? 16 : 42}%)`);
    const depth = Math.min(w, h) * 0.017;
    for (let i = 1; i <= depth; i++) g.drawImage(edge, i * 0.7, i);
  }
  g.drawImage(stamp('lit', tone.lit), 0, 0);
  return canvas;
}
