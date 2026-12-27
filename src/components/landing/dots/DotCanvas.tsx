'use client';

import { FC, useEffect, useRef, useState } from 'react';
import { DotMark } from '@/components/brand/DotMark';
import { logoShape } from './shapes';
import { stage } from './stage';

const SIDE = 230;
const FILL_MS = 750;

/**
 * The one canvas behind a page. With `intro`, a hard load opens on a cover that
 * hides the whole page while the mark fills with colour. The mark then breaks
 * into dots, which fly to whatever part of the page is on screen.
 */
export const DotCanvas: FC<{ intro?: boolean }> = ({ intro = false }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [cover, setCover] = useState<'on' | 'off' | 'gone'>(intro ? 'on' : 'gone');
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const root = document.documentElement;
    if (!intro || root.dataset.seen) { root.dataset.seen = '1'; setCover('gone'); return stage.start(canvas); }
    let stop = () => {};
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const open = setTimeout(() => {
      root.dataset.seen = '1';
      stop = stage.start(canvas, { shape: logoShape(SIDE, SIDE), x: (root.clientWidth - SIDE) / 2, y: (window.innerHeight - SIDE) / 2 });
      setCover('off');
    }, calm ? 0 : Math.max(0, FILL_MS + 150 - performance.now()));
    const done = setTimeout(() => setCover('gone'), FILL_MS + 1100);
    return () => { clearTimeout(open); clearTimeout(done); stop(); };
  }, [intro]);
  return (
    <>
      <canvas ref={ref} className="ak-dots" aria-hidden="true" />
      {cover !== 'gone' && <div className="ak-splash" data-off={cover === 'off'} aria-hidden="true"><DotMark /></div>}
    </>
  );
};
