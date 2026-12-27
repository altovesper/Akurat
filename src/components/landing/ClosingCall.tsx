'use client';

import { FC, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Halo } from './dots/Halo';
import { logoShape } from './dots/shapes';
import { stage } from './dots/stage';
import { Title } from './Title';

export const ClosingCall: FC = () => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => (box.current ? stage.register('akhir', box.current, (w, h) => logoShape(w, h, true)) : undefined), []);
  return (
    <section className="ak-close">
      <Halo tone="night" turn={200} style={{ width: 'max(480px, 60vw)', right: '-14vw', top: '-10vw' }} />
      <Halo tone="night" turn={-40} style={{ width: 'max(260px, 26vw)', left: '-9vw', bottom: '-10vw' }} />
      <div>
        <Title lines={['Hari ini ~ragu,~', 'besok *paham.*']} tone="#fec41f" />
        <div className="ak-row">
          <Link href="/register" className="ak-btn ak-btn-sun">Mulai belajar</Link>
          <Link href="/exam/login" className="ak-btn ak-btn-line">Saya punya kode ujian</Link>
        </div>
      </div>
      <div className="ak-close-mark" ref={box} />
    </section>
  );
};
