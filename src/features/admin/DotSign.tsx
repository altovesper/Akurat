'use client';

import { FC, useEffect, useRef } from 'react';
import { BOARD, SIGNS } from './signs';

const PITCH = 8;
const SIZE = BOARD * PITCH;
type Spot = [number, number];
const spotsOf = (sign: string): Spot[] => (SIGNS[sign] ?? SIGNS.home).flatMap((row, y) => Array.from({ length: BOARD }, (_, x) => x).flatMap((x): Spot[] => ((row >> (BOARD - 1 - x)) & 1 ? [[x, y]] : [])));

/** Where the dots stood on the page before, so they walk from one sign to the next. */
let before: Spot[] | null = null;

/** The sign of a page, made of dots on the same grid as the band behind it. */
export const DotSign: FC<{ sign: string }> = ({ sign }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = canvas.height = SIZE * ratio;
    pen.scale(ratio, ratio);
    pen.fillStyle = getComputedStyle(canvas).color;
    const to = spotsOf(sign);
    const from = before ?? to.map(([x]): Spot => [x, BOARD + 4]);
    before = to;
    const draw = (t: number) => {
      pen.clearRect(0, 0, SIZE, SIZE);
      to.forEach(([x, y], i) => {
        const [x0, y0] = from[Math.floor((i / to.length) * from.length)];
        const late = (i / to.length) * 0.35;
        const p = Math.min(1, Math.max(0, (t - late) / 0.65));
        const k = 1 - (1 - p) ** 3;
        pen.beginPath();
        pen.arc((x0 + (x - x0) * k + 0.5) * PITCH, (y0 + (y - y0) * k + 0.5) * PITCH, 2.9, 0, Math.PI * 2);
        pen.fill();
      });
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1);
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 750);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [sign]);
  return <canvas ref={ref} className="a-sign-big" style={{ width: SIZE, height: SIZE }} aria-hidden="true" />;
};
