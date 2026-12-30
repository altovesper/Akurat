'use client';

import { CSSProperties, FC, ReactNode, useCallback, useRef, useState } from 'react';

interface PaperProps {
  /** Size of the sheet in pixels at 96 dpi. */
  width: number;
  height: number;
  /** How much larger it is on real paper. */
  print?: number;
  children: ReactNode;
}
/** A printed page that keeps its proportions: the whole sheet shrinks to fit the screen, and prints at full size. */
export const Paper: FC<PaperProps> = ({ width, height, print = 1, children }) => {
  const [scale, setScale] = useState(1);
  const watcher = useRef<ResizeObserver | null>(null);
  const box = useCallback(
    (node: HTMLElement | null) => {
      watcher.current?.disconnect();
      if (!node) return;
      watcher.current = new ResizeObserver(() => setScale(Math.min(print, node.clientWidth / width)));
      watcher.current.observe(node);
    },
    [width, print]
  );
  return (
    <div ref={box} className="e-paper" style={{ height: height * scale, '--print': print } as CSSProperties}>
      <div style={{ width, height, transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
};
