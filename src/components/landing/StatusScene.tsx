'use client';

import { FC, ReactNode, useEffect, useRef } from 'react';
import Link from 'next/link';
import '@/app/landing.css';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { DotCanvas } from './dots/DotCanvas';
import { Halo } from './dots/Halo';
import { brokenShape, figureShape } from './dots/shapes';
import { stage } from './dots/stage';
import { akFonts } from './fonts';
import { Title } from './Title';

interface StatusSceneProps {
  /** Digits to write in dots. Without them the mark lies in pieces until `whole`. */
  code?: string;
  whole?: boolean;
  lines: string[];
  text: string;
  children: ReactNode;
  /** Shown under a header that already carries the logo. */
  inside?: boolean;
}

export const StatusScene: FC<StatusSceneProps> = ({ code, whole = false, lines, text, children, inside = false }) => {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef(whole);
  live.current = whole;
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('status', node, (w, h) => (code ? figureShape(w, h, code) : brokenShape(w, h, live.current)));
    document.fonts.ready.then(() => stage.refresh('status'));
    return off;
  }, [code]);
  useEffect(() => { stage.refresh('status'); }, [whole]);

  const Tag = inside ? 'div' : 'main';
  return (
    <div className={`ak ${akFonts}`}>
      <DotCanvas />
      <Tag id={inside ? undefined : 'main-content'} className="ak-state" data-inside={inside}>
        <Halo tone="lav" turn={200} style={{ width: 'max(480px, 54vw)', right: '-10vw', top: '-8vw' }} />
        <Halo tone="blue" turn={-50} style={{ width: 'max(260px, 26vw)', left: '-9vw', bottom: '-3vw' }} />
        {!inside && <Link href="/" className="ak-state-logo"><AkuratLogo /></Link>}
        <div className="ak-state-say">
          <Title lines={lines} />
          <p>{text}</p>
          {children}
        </div>
        <div className="ak-state-art" ref={box} aria-hidden="true" />
      </Tag>
    </div>
  );
};
