'use client';

import Link from 'next/link';
import { CSSProperties, FC, useEffect, useRef, useState } from 'react';
import '@/app/landing.css';
import { akFonts } from './fonts';
import { AkuratLogo } from '@/components/brand/AkuratLogo';

const LINKS = [
  { id: 'materi', label: 'Materi' },
  { id: 'kelas', label: 'Kelas' },
  { id: 'ujian', label: 'Ujian' },
  { id: 'sertifikat', label: 'Sertifikat' },
  { id: 'guru', label: 'Untuk guru' },
  { id: 'harga', label: 'Harga' },
  { id: 'faq', label: 'FAQ' },
];

/** The first two live inside the opening screen, which listens for this. */
const tell = (id: string) => window.dispatchEvent(new CustomEvent('ak:part', { detail: `#${id}` }));

/**
 * The menu is a small copy of the exam road: grey stations that take on colour
 * as the visitor passes them.
 */
export const LandingNavbar: FC = () => {
  const [open, setOpen] = useState(false);
  const [low, setLow] = useState(false);
  const [at, setAt] = useState(-1);
  const [hint, setHint] = useState<number | null>(null);
  const [marks, setMarks] = useState<number[]>([]);
  const road = useRef<HTMLElement>(null);

  useEffect(() => {
    const measure = () => {
      const nav = road.current;
      if (nav) setMarks(Array.from(nav.querySelectorAll('a')).map((a) => a.offsetLeft + a.offsetWidth / 2));
    };
    measure();
    document.fonts.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      setLow(window.scrollY > 24);
      const hero = document.querySelector<HTMLElement>('.ak-hero');
      if (!hero) return;
      const line = window.innerHeight * 0.45;
      let on = { materi: 0, kelas: 1 }[hero.dataset.part ?? ''] ?? -1;
      LINKS.forEach((l, i) => { const el = document.getElementById(l.id); if (el && el.getBoundingClientRect().top < line) on = i; });
      const real = document.getElementById('alur');
      if (on === 3 && real && real.getBoundingClientRect().top < line) on = 3.5;
      setAt(on);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    const hero = document.querySelector('.ak-hero');
    const watch = new MutationObserver(ask);
    if (hero) watch.observe(hero, { attributes: true, attributeFilter: ['data-part'] });
    window.addEventListener('scroll', ask, { passive: true });
    return () => { cancelAnimationFrame(raf); watch.disconnect(); window.removeEventListener('scroll', ask); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', close);
    document.documentElement.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', close); document.documentElement.style.overflow = ''; };
  }, [open]);

  const first = marks[0] ?? 0;
  const last = marks[marks.length - 1] ?? 0;
  const spot = hint ?? at;
  const head = spot < 0 ? first : ((marks[Math.floor(spot)] ?? first) + (marks[Math.ceil(spot)] ?? first)) / 2;

  return (
    <header className={`ak-nav ${akFonts}`} data-low={low} data-open={open}>
      <div className="ak-wrap">
        <Link href="/" className="ak-logo" onClick={() => setOpen(false)}><AkuratLogo /></Link>
        <nav className="ak-nav-links" aria-label="Utama" ref={road} onPointerLeave={() => setHint(null)}
          style={{ '--from': `${first}px`, '--to': `${last}px`, '--head': `${head}px` } as CSSProperties}>
          {LINKS.map((l, i) => (
            <Link key={l.id} href={`/#${l.id}`} data-done={at >= i} aria-current={at === i ? 'true' : undefined}
              onPointerEnter={() => setHint(i)} onFocus={() => setHint(i)} onBlur={() => setHint(null)} onClick={() => tell(l.id)}>{l.label}</Link>
          ))}
          <span className="ak-nav-road" aria-hidden="true" data-on={at >= 0 || hint !== null} />
        </nav>
        <div className="ak-nav-act">
          <Link href="/exam/login" className="ak-btn ak-btn-soft">Masuk ujian</Link>
          <Link href="/login" className="ak-btn">Masuk kelas</Link>
        </div>
        <button type="button" className="ak-burger" aria-expanded={open} aria-controls="ak-menu" onClick={() => setOpen((v) => !v)}>
          <span className="ak-nine" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
          <span className="sr-only">{open ? 'Tutup menu' : 'Buka menu'}</span>
        </button>
      </div>
      <nav id="ak-menu" className="ak-menu" aria-label="Menu" hidden={!open}>
        <ol>
          {LINKS.map((l, i) => (
            <li key={l.id} data-done={at >= i} style={{ '--n': i } as CSSProperties}>
              <Link href={`/#${l.id}`} aria-current={at === i ? 'true' : undefined} onClick={() => { setOpen(false); tell(l.id); }}>{l.label}</Link>
            </li>
          ))}
        </ol>
        <Link href="/login" className="ak-btn">Masuk kelas</Link>
        <Link href="/exam/login" className="ak-btn ak-btn-soft">Masuk ujian</Link>
      </nav>
    </header>
  );
};
