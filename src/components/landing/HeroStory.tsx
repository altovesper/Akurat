'use client';

import { CSSProperties, FC, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { ClassChat } from './ClassChat';
import { atomShape, bubbleShape, ELEMENTS, logoShape } from './dots/shapes';
import { Halo } from './dots/Halo';
import { stage } from './dots/stage';
import { Line } from './Title';

const PARTS = [
  { id: 'awal', tone: '#8048ff', tab: 'AKURAT', ms: 6500, title: ['Dari ~menebak~', 'jadi *paham.*'], text: 'AKURAT mencari tahu mana yang benar-benar kamu pahami dan mana yang cuma kebetulan benar.' },
  { id: 'materi', tone: '#1e82ff', tab: 'Materi', ms: 14400, title: ['Yang ~tak terlihat~', 'jadi *kelihatan.*'], text: 'Lima materi kimia, dari konsep mol sampai konsentrasi larutan. Satu materi selesai dalam 15 sampai 30 menit, lengkap dengan latihannya.' },
  { id: 'kelas', tone: '#f0443a', tab: 'Kelas', ms: 15000, title: ['Kalau ~bingung,~', 'langsung *tanya.*'], text: 'Masuk dengan kode dari gurumu. Materi, tugas, ujian, dan obrolan ada di satu tempat.' },
];
const ELEMENT_MS = 3600;

export const HeroStory: FC = () => {
  const [at, setAt] = useState(0);
  const [auto, setAuto] = useState(true);
  const [seen, setSeen] = useState(true);
  const [el, setEl] = useState(0);
  const [still, setStill] = useState(false);
  const held = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ at, el });
  live.current = { at, el };

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setAuto(false); setStill(true); setEl(1); }
    const off = stage.register('hero', node, (w, h) => {
      const now = live.current;
      if (now.at === 1) return atomShape(w, h, ELEMENTS[now.el]);
      return now.at === 2 ? bubbleShape(node) : logoShape(w, h);
    });
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    io.observe(node);
    return () => { off(); io.disconnect(); };
  }, []);

  useEffect(() => { stage.refresh('hero'); }, [at, el]);

  // The atom keeps moving on to the next element, and waits longer after a click.
  useEffect(() => {
    if (at !== 1 || !seen || still) return;
    const id = setTimeout(() => { held.current = false; setEl((i) => (i + 1) % ELEMENTS.length); }, held.current ? ELEMENT_MS * 2 : ELEMENT_MS);
    return () => clearTimeout(id);
  }, [at, el, seen, still]);

  const go = useCallback((i: number) => { setAuto(false); setAt(i); }, []);
  useEffect(() => {
    const byHash = (hash: string) => {
      const i = PARTS.findIndex((p) => `#${p.id}` === hash);
      if (i > 0) { go(i); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    };
    const onPart = (e: Event) => byHash((e as CustomEvent<string>).detail);
    const onHash = () => byHash(window.location.hash);
    onHash();
    window.addEventListener('ak:part', onPart);
    window.addEventListener('hashchange', onHash);
    return () => { window.removeEventListener('ak:part', onPart); window.removeEventListener('hashchange', onHash); };
  }, [go]);

  const element = ELEMENTS[el];

  return (
    <section className="ak-hero" data-part={PARTS[at].id} aria-label="Pengenalan AKURAT">
      <Halo tone="lav" turn={200} style={{ width: 'max(520px, 56vw)', right: '-9vw', top: '-8vw' }} />
      <Halo tone="blue" turn={-50} style={{ width: 'max(300px, 27vw)', left: '-9vw', bottom: 0 }} />
      <div className="ak-hero-text">
        {PARTS.map((p, i) => {
          const Tag = i === 0 ? 'h1' : 'h2';
          return (
            <div key={p.id} className="ak-say" data-on={at === i} aria-hidden={at !== i} style={{ '--firm': p.tone } as CSSProperties}>
              <Tag>
                {p.title.map((line) => (
                  <span key={line} className="ak-line"><span><Line text={line} /></span>{' '}</span>
                ))}
              </Tag>
              <p>{p.text}</p>
            </div>
          );
        })}
      </div>

      <div className="ak-hero-act">
        <Link href="/register" className="ak-btn">Mulai belajar</Link>
        <a href="#ujian" className="ak-btn ak-btn-soft">Coba ujiannya</a>
      </div>

      <div className="ak-arena" ref={box}>
        {at === 2 && <ClassChat onTouch={() => setAuto(false)} play={seen} />}
      </div>

      {at === 1 && (
        <div className="ak-atom">
          <div role="group" aria-label="Pilih unsur">
            {ELEMENTS.map((e, i) => (
              <button key={e.sym} type="button" aria-pressed={i === el} aria-label={e.name} onClick={() => { setAuto(false); held.current = true; setEl(i); }}>
                <small>{e.p}</small><b>{e.sym}</b><span>{e.name}</span>
              </button>
            ))}
          </div>
          <p>
            <span><i style={{ background: '#f0443a' }} />{element.p} proton</span>{' '}
            <span><i style={{ background: '#457cff' }} />{element.n || 'tanpa'} neutron</span>{' '}
            <span><i style={{ background: '#7133fd' }} />{element.p} elektron</span>
          </p>
        </div>
      )}

      <div className="ak-tabs">
        <div role="group" aria-label="Bagian">
          {PARTS.map((p, i) => (
            <button key={p.id} type="button" aria-pressed={at === i} onClick={() => go(i)}>
              <span className="ak-bar" aria-hidden="true">
                {at === i && (
                  <i key={String(auto)} data-run={auto} style={{ animationDuration: `${p.ms}ms`, animationPlayState: seen ? 'running' : 'paused' }}
                    onAnimationEnd={() => { if (auto) { if (!still) setEl(0); setAt((i + 1) % PARTS.length); } }} />
                )}
              </span>
              {p.tab}
            </button>
          ))}
        </div>
        <button type="button" className="ak-pause" onClick={() => setAuto((v) => !v)}>
          {auto ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
          <span className="sr-only">{auto ? 'Hentikan putaran' : 'Putar otomatis'}</span>
        </button>
      </div>
    </section>
  );
};
