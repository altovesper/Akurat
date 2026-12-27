import { stage } from './stage';

type G = CanvasRenderingContext2D;
type Dot = [x: number, y: number, c: string];

/**
 * Where a drawing opens up. It trails the pointer and swells and closes slowly,
 * so nothing in the drawing ever jumps. `stray` gives it a path of its own
 * while nobody is pointing.
 */
export class Lens {
  x = 0;
  y = 0;
  r = 0;
  constructor(private size: number, private stray?: (t: number) => [number, number]) {}

  /** Measures in the drawing's own units: `z` of the scene per unit, from `ox`, `oy`. */
  follow(w: number, h: number, t: number, dt: number, z = 1, ox = 0, oy = 0) {
    const { x, y } = stage.local;
    const inside = x > -30 && y > -30 && x < w + 30 && y < h + 30;
    const goal: [number, number] | undefined = inside ? [(x - ox) / z, (y - oy) / z] : this.stray?.(t);
    if (goal) {
      const f = this.r < 1 ? 1 : 1 - Math.exp(-dt * (inside ? 13 : 3));
      this.x += (goal[0] - this.x) * f;
      this.y += (goal[1] - this.y) * f;
    }
    this.r += ((goal ? this.size : 0) - this.r) * (1 - Math.exp(-dt * (goal ? 7 : 4.5)));
    return this;
  }

  /** 1 at the centre, 0 from the rim outwards. */
  near(x: number, y: number) {
    return this.r < 1 ? 0 : Math.max(0, 1 - Math.hypot(x - this.x, y - this.y) / this.r);
  }
}

/** Draws `solid`, except inside the lens, where the same picture stands open in dots. */
export function openUp(g: G, lens: Lens, solid: () => void, dots: Dot[], s: number, ink?: (i: number) => string) {
  if (lens.r < 2) { solid(); return; }
  g.save();
  g.beginPath();
  g.rect(-4000, -4000, 8000, 8000);
  g.moveTo(lens.x + lens.r, lens.y);
  g.arc(lens.x, lens.y, lens.r, 0, 6.2832, true);
  g.clip('evenodd');
  solid();
  g.restore();
  dots.forEach(([x, y, c], i) => {
    const dx = x - lens.x;
    const dy = y - lens.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > lens.r + s * 0.5) return;
    const f = Math.min(1, d / lens.r);
    const out = Math.sin(f * Math.PI) * s * 0.95;
    g.fillStyle = ink ? ink(i) : c;
    g.beginPath();
    g.arc(x + (dx / d) * out, y + (dy / d) * out, s * (0.27 + 0.31 * f * f * (3 - 2 * f)), 0, 6.2832);
    g.fill();
  });
}
