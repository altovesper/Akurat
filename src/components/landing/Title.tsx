'use client';

import { CSSProperties, FC, useEffect, useRef, useState } from 'react';

type Bit = { text: string; look?: string };
/** `~word~` is what is still unsure, in sun yellow; `*word*` is what is known, in the section colour. */
export function bits(line: string): Bit[] {
  return line.split(/(~[^~]+~|\*[^*]+\*)/).filter(Boolean).map((p) => (p[0] === '~' ? { text: p.slice(1, -1), look: 'ak-loose' } : p[0] === '*' ? { text: p.slice(1, -1), look: 'ak-firm' } : { text: p }));
}

export const Line: FC<{ text: string }> = ({ text }) => (
  <>{bits(text).map((b, i) => (b.look ? <span key={i} className={b.look}>{b.text}</span> : b.text))}</>
);

export const Title: FC<{ lines: string[]; tone?: string; className?: string }> = ({ lines, tone, className }) => {
  const ref = useRef<HTMLHeadingElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.6 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <h2 ref={ref} className={`ak-title ${className ?? ''}`} data-seen={seen} style={tone ? ({ '--firm': tone } as CSSProperties) : undefined}>
      {lines.map((l) => <span key={l} className="ak-line"><Line text={l} />{' '}</span>)}
    </h2>
  );
};
