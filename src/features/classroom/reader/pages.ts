import { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface Layout {
  pages: number;
  /** Page on which every section starts and ends. */
  from: number[];
  to: number[];
}
interface Pages extends Layout {
  page: number;
  ready: boolean;
  go: (page: number) => void;
  goSection: (index: number) => void;
}

/** Lays a long text out in columns, one or two per screen, and turns them like pages. */
export function usePagesOf(frame: RefObject<HTMLElement>, flow: RefObject<HTMLElement>, start: number, key: string): Pages {
  const [layout, setLayout] = useState<Layout>({ pages: 1, from: [0], to: [0] });
  const [page, setPage] = useState(0);
  const [ready, setReady] = useState(false);
  const now = useRef({ page: 0, anchor: null as Element | null, opened: false });

  const stride = useCallback(() => (frame.current?.getBoundingClientRect().width ?? 1) + (parseFloat(getComputedStyle(flow.current!).columnGap) || 0), [frame, flow]);
  const pageOf = useCallback(
    (node: Element, end = false) => {
      const boxes = node.getClientRects();
      if (!boxes.length) return 0;
      const box = boxes[end ? boxes.length - 1 : 0];
      return Math.max(0, Math.floor((box.left - flow.current!.getBoundingClientRect().left + 4) / stride()));
    },
    [flow, stride],
  );
  const show = useCallback(
    (next: number, smooth: boolean) => {
      const node = flow.current;
      if (!node) return;
      node.classList.toggle('pindah', smooth);
      node.style.transform = `translate3d(${-next * stride()}px,0,0)`;
      now.current.page = next;
      // The first thing on this page keeps its place when the window changes size.
      now.current.anchor = Array.from(node.querySelectorAll('.bk-bab > *')).find((x) => pageOf(x) === next) ?? null;
      setPage(next);
    },
    [flow, stride, pageOf],
  );

  const measure = useCallback(() => {
    const [box, node] = [frame.current, flow.current];
    if (!box || !node || !box.clientHeight) return;
    node.style.setProperty('--h', `${box.clientHeight}px`);
    const parts = Array.from(node.querySelectorAll<HTMLElement>('.bk-bab'));
    parts.forEach((p) => p.removeAttribute('style'));
    // A section that would start near the foot of a column starts on the next one.
    parts.forEach((p, i) => {
      const head = p.firstElementChild?.getClientRects()[0];
      if (i && head && head.top - box.getBoundingClientRect().top > box.clientHeight * 0.6) p.style.cssText = 'break-before: column; margin-top: 0';
    });
    const pages = Math.max(1, Math.ceil((node.scrollWidth + stride() - box.clientWidth - 4) / stride()));
    const from = parts.map((p) => pageOf(p.firstElementChild ?? p));
    const to = parts.map((p) => Math.min(pages - 1, pageOf(p.lastElementChild ?? p, true)));
    setLayout({ pages, from, to });
    const { anchor, opened } = now.current;
    const target = !opened ? (from[start] ?? 0) : anchor?.isConnected ? pageOf(anchor) : now.current.page;
    now.current.opened = true;
    show(Math.min(pages - 1, target), false);
    setReady(true);
  }, [frame, flow, stride, pageOf, show, start]);

  useLayoutEffect(() => {
    const [box, node] = [frame.current, flow.current];
    if (!box || !node) return;
    let timer = 0;
    const soon = () => {
      cancelAnimationFrame(timer);
      timer = requestAnimationFrame(measure);
    };
    measure();
    const size = new ResizeObserver(soon);
    size.observe(box);
    // Pictures, formulas and opened answers change the height of the text.
    const inside = new ResizeObserver(soon);
    node.querySelectorAll('.bk-bab > *').forEach((x) => inside.observe(x));
    node.addEventListener('load', soon, true);
    void document.fonts.ready.then(soon);
    return () => {
      cancelAnimationFrame(timer);
      size.disconnect();
      inside.disconnect();
      node.removeEventListener('load', soon, true);
    };
  }, [frame, flow, measure, key]);

  const go = useCallback((next: number) => show(Math.max(0, Math.min(layout.pages - 1, next)), true), [show, layout.pages]);
  const goSection = useCallback((i: number) => go(layout.from[i] ?? 0), [go, layout.from]);

  // Tabbing or searching can reach something on another page: turn to it instead of scrolling the frame.
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const back = () => {
      if (box.scrollLeft || box.scrollTop) box.scrollTo(0, 0);
    };
    const focus = (e: FocusEvent) => {
      const at = pageOf(e.target as Element);
      back();
      if (at !== now.current.page) show(at, true);
    };
    box.addEventListener('scroll', back);
    box.addEventListener('focusin', focus);
    return () => {
      box.removeEventListener('scroll', back);
      box.removeEventListener('focusin', focus);
    };
  }, [frame, pageOf, show]);

  return { ...layout, page, ready, go, goSection };
}

/** A finger drags the page along; a short flick turns it. */
export function useSwipe(frame: RefObject<HTMLElement>, turn: (by: number) => void) {
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    let start: { x: number; y: number; t: number } | null = null;
    const down = (e: TouchEvent) => {
      start = (e.target as Element).closest('input, iframe, .tblw, .rms') || e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    };
    const up = (e: TouchEvent) => {
      if (!start) return;
      const [dx, dy] = [e.changedTouches[0].clientX - start.x, e.changedTouches[0].clientY - start.y];
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - start.t < 900) turn(dx < 0 ? 1 : -1);
      start = null;
    };
    node.addEventListener('touchstart', down, { passive: true });
    node.addEventListener('touchend', up, { passive: true });
    return () => {
      node.removeEventListener('touchstart', down);
      node.removeEventListener('touchend', up);
    };
  }, [frame, turn]);
}
