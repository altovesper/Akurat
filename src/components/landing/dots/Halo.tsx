'use client';

import { CSSProperties, FC, useEffect, useRef } from 'react';

const INK = { lav: '#ece7ff', blue: '#e3ecff', rose: '#ffeae7', sun: '#fff4d3', night: '#4720b4', lilac: '#d9ccff', sky: '#c4d6fe' };

/** A pale printed disc: even on one side, thinning into fine dots on the other. It never moves. */
export const Halo: FC<{ tone: keyof typeof INK; turn?: number; style: CSSProperties }> = ({ tone, turn = 0, style }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    const draw = () => {
      const side = cv.clientWidth;
      const d = Math.min(1.5, window.devicePixelRatio || 1);
      if (!side || cv.width === Math.round(side * d)) return;
      cv.width = cv.height = Math.round(side * d);
      g.setTransform(d, 0, 0, d, 0, 0);
      const R = side / 2;
      const a = (turn * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const wash = g.createLinearGradient(R + c * R * 0.25, R + s * R * 0.25, R - c * R * 0.55, R - s * R * 0.55);
      wash.addColorStop(0, `${INK[tone]}00`);
      wash.addColorStop(1, INK[tone]);
      g.fillStyle = wash;
      g.beginPath();
      g.arc(R, R, R - 1, 0, 7);
      g.fill();
      g.fillStyle = INK[tone];
      const gap = 11;
      g.beginPath();
      for (let y = 0, row = 0; y < side; y += gap * 0.866, row++)
        for (let x = (row % 2) * (gap / 2); x < side; x += gap) {
          const u = (x - R) / R;
          const v = (y - R) / R;
          const rim = Math.min(1, (1 - Math.hypot(u, v)) * R / 14);
          const f = Math.min(1, Math.max(0, 0.62 - (u * c + v * s) * 0.8));
          const r = f * gap * 0.4 * Math.max(0, rim);
          if (r > 0.35) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
        }
      g.fill();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [tone, turn]);
  return <canvas ref={ref} className="ak-halo" style={style} aria-hidden="true" />;
};
