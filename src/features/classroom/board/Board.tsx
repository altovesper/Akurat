'use client';

import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { BoardSpec } from '../types';
import { DotEngine } from './engine';
import type { Drawn } from './draw';

export const text = (value: string | number): BoardSpec => ({ kind: 'text', text: String(value) });

interface BoardProps {
  spec: BoardSpec;
  color: string;
  /** Dot size on a laptop and on a phone. */
  cell?: [number, number];
  still?: boolean;
  carry?: boolean;
  /** Share already read. Unread parts stay colourless dots. */
  fill?: number;
  dotsOnly?: boolean;
  /** Skip the wave when the shape changes, for example while typing. */
  quick?: boolean;
  className?: string;
}
export interface BoardHandle {
  ripple: () => void;
  /** Colour everything from the pointer outwards, or go back. */
  preview: (on: boolean, at?: { clientX: number; clientY: number }) => void;
}

const pictures = new Map<string, Promise<HTMLImageElement>>();
const picture = (url: string) => {
  const known = pictures.get(url);
  if (known) return known;
  const load = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
  pictures.set(url, load);
  return load;
};
const fontReady = () => document.fonts.load('900 40px Nunito').catch(() => []);
/** Only our own files can be read back from a canvas; other pictures are shown as they are. */
const ownFile = (url: string) => url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:');

const shown = (color: string, fill: number) => (fill < 1 && !fill ? 'polos' : color);

const BoardBase = forwardRef<BoardHandle, BoardProps>(function Board({ spec, color, cell = [7.5, 6], still, carry, fill = 1, dotsOnly, quick, className = '' }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<DotEngine | null>(null);
  const [broken, setBroken] = useState(false);
  const key = JSON.stringify(spec);
  const plain = spec.kind === 'photo' && (spec.plain || broken || !ownFile(spec.url));
  const drawn = useRef<Drawn>(spec);

  useEffect(() => setBroken(false), [key]);
  useEffect(() => {
    if (plain) {
      // The canvas is gone; the next drawing gets a new one.
      engine.current?.dispose();
      engine.current = null;
      return;
    }
    if (!canvas.current) return;
    let live = true;
    const current = JSON.parse(key) as Drawn;
    const start = async () => {
      if (current.kind === 'photo') {
        try {
          current.image = await picture(current.url);
        } catch {
          if (live) setBroken(true);
          return;
        }
      } else await fontReady();
      if (!live || !canvas.current) return;
      drawn.current = current;
      if (engine.current) {
        engine.current.options.fill = fill || 1;
        engine.current.change(current, { color: shown(color, fill), quick });
        return;
      }
      const width = window.innerWidth;
      const size = width < 821 ? cell[1] : width > 1700 ? cell[0] * 1.25 : cell[0];
      engine.current = new DotEngine(canvas.current, { spec: current, color: shown(color, fill), cell: size, moves: !still, carry: !!carry, fill: fill || 1, dotsOnly: !!dotsOnly || fill < 1 });
    };
    void start();
    return () => {
      live = false;
    };
    // The size of a dot is fixed once a board is on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, color, fill, plain]);

  useEffect(
    () => () => {
      engine.current?.dispose();
      engine.current = null;
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    ripple: () => engine.current?.ripple(),
    preview: (on, at) => {
      if (fill >= 1 || !engine.current || !canvas.current) return;
      const box = canvas.current.getBoundingClientRect();
      engine.current.options.fill = on ? 1 : fill || 1;
      engine.current.change(drawn.current, { color: on ? color : shown(color, fill), x: at ? at.clientX - box.left : box.width / 2, y: at ? at.clientY - box.top : box.height, quick: true });
    },
  }));

  if (plain && spec.kind === 'photo') {
    return (
      <div className={`cv asli ${className}`}>
        {broken ? null : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={spec.url} alt="" onError={() => setBroken(true)} />
        )}
      </div>
    );
  }
  return (
    <div className={`cv ${className}`}>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
});
export const Board = memo(BoardBase, (a, b) => {
  const { spec: sa, cell: ca, ...restA } = a;
  const { spec: sb, cell: cb, ...restB } = b;
  void ca;
  void cb;
  return JSON.stringify(sa) === JSON.stringify(sb) && (Object.keys({ ...restA, ...restB }) as Array<keyof typeof restA>).every((k) => restA[k] === restB[k]);
});
