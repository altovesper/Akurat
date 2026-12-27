'use client';

import { CSSProperties, FC, ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import '@/app/landing.css';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { DotCanvas } from '@/components/landing/dots/DotCanvas';
import { Halo } from '@/components/landing/dots/Halo';
import { roadShape } from '@/components/landing/dots/road';
import { atomShape, Element, ELEMENTS, figureShape } from '@/components/landing/dots/shapes';
import { stage } from '@/components/landing/dots/stage';
import { akFonts } from '@/components/landing/fonts';
import { Title } from '@/components/landing/Title';

/** Ways through the exam that the ticket walks by itself. */
const WALKS = [[true, false, true], [false, true, true], [true, true, true], [false, false, true]];
const ASK = { text: '?', c: '#fec41f', edge: '#c98400' };
const SENT = { text: '!', c: '#5b2be0', edge: '#2d1086' };

interface AuthSceneProps {
  /** The class side is violet and holds an atom, the exam side is blue and holds a ticket. */
  kind: 'kelas' | 'ujian';
  art: 'atom' | 'kartu' | 'tanya';
  lines: string[];
  text: string;
  /** The visitor's own atom. Without one the atom keeps changing. */
  atom?: Element | null;
  note?: string;
  ticket?: { name: string; school?: string };
  /** How far the form is: steps on the road, or whether the question is settled. */
  step?: number;
  onForget?: () => void;
  children: ReactNode;
}

export const AuthScene: FC<AuthSceneProps> = ({ kind, art, lines, text, atom, note, ticket, step, onForget, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(1);
  const el = atom ?? ELEMENTS[beat % ELEMENTS.length];
  const live = useRef({ beat, step, el });
  live.current = { beat, step, el };
  const moving = art === 'atom' ? !atom : art === 'kartu' && step === undefined;

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('masuk', node, (w, h) => {
      const now = live.current;
      if (art === 'atom') return atomShape(w, h, now.el);
      if (art === 'kartu') return roadShape(w, h, now.step === undefined ? WALKS[Math.floor(now.beat / 4) % WALKS.length].slice(0, now.beat % 4) : WALKS[2].slice(0, now.step));
      const m = now.step ? SENT : ASK;
      return figureShape(w, h, m.text, m);
    });
    document.fonts.ready.then(() => stage.refresh('masuk'));
    return off;
  }, [art]);
  useEffect(() => { stage.refresh('masuk', art === 'kartu' ? 'calm' : 'fly'); }, [art, step, art === 'atom' ? el.sym : beat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!moving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => { if (!document.hidden) setBeat((v) => v + 1); }, art === 'atom' ? 4600 : 2100);
    return () => clearInterval(id);
  }, [moving, art]);

  const exam = kind === 'ujian';
  const long = Math.max(...lines.map((l) => l.replace(/[~*]/g, '').length));
  return (
    <div className={`ak ${akFonts}`}>
      <DotCanvas />
      <div className="ak-auth" data-kind={kind} data-art={art}>
        <div className="ak-auth-side">
          <Halo tone={exam ? 'sky' : 'lilac'} turn={-45} style={{ width: '92%', left: '-26%', bottom: '-34%' }} />
          <Halo tone="sun" turn={160} style={{ width: '46%', right: '-15%', top: '-13%' }} />
          <Link href="/" className="ak-auth-logo"><AkuratLogo exam={exam} /></Link>
          <div className="ak-auth-say" style={{ '--fit': Math.min(1, 17 / long) } as CSSProperties}>
            <Title lines={lines} tone={exam ? '#1e82ff' : '#8048ff'} />
            <p>{text}{onForget && <> <button type="button" onClick={onForget}>Bukan kamu?</button></>}</p>
          </div>
          {art === 'kartu' ? (
            <div className="ak-ticket">
              <div className="ak-ticket-top"><AkuratLogo exam tone="white" /><span>Kartu peserta</span></div>
              <div className="ak-ticket-who">
                <div><small>Nama</small><b data-empty={!ticket?.name}>{ticket?.name || 'Namamu'}</b><span>{ticket?.school || 'Tiga tahap, 36 soal'}</span></div>
                <Clock />
              </div>
              <div className="ak-ticket-road"><div ref={box} aria-hidden="true" /></div>
            </div>
          ) : (
            <div className="ak-auth-art" ref={box} aria-hidden="true" />
          )}
          {art === 'atom' && (
            <div className="ak-tile" aria-live={atom ? 'polite' : undefined}>
              <p key={el.sym}><small>{el.p}</small><b>{el.sym}</b><span>{el.name}</span></p>
              <span>{note ?? `${el.p} proton, ${el.n || 'tanpa'} neutron, ${el.p} elektron.`}</span>
            </div>
          )}
        </div>
        <div className="ak-auth-main">
          <p className="ak-auth-swap">
            <span>{exam ? 'Mau belajar di kelas?' : 'Punya kode ujian?'}</span>
            <Link href={exam ? '/login' : '/exam/login'} className="ak-btn ak-btn-soft">{exam ? 'Masuk kelas' : 'Masuk ujian'}</Link>
          </p>
          <section className="ak-auth-form">{children}</section>
          <footer className="ak-auth-end">
            <p>© 2026 AKURAT</p>
            <nav aria-label="Bantuan">
              <a href="mailto:hello.akurat@gmail.com">Butuh bantuan?</a>
              <Link href="/privacy">Privasi</Link>
              <Link href="/terms">Ketentuan</Link>
            </nav>
          </footer>
        </div>
      </div>
    </div>
  );
};

/** Exam day runs on the clock, so the ticket carries a real one. */
const Clock: FC = () => {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const day = now?.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
  const hour = now?.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
  return <div><small>{day ?? '\u00a0'}</small><b>{hour?.split(' ')[0] ?? '\u00a0'}</b><span>{hour?.split(' ')[1] ?? '\u00a0'}</span></div>;
};
