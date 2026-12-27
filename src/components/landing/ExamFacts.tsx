'use client';

import { CSSProperties, FC, MouseEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { Halo } from './dots/Halo';
import { LAST, REST, track, trackShape } from './dots/road';
import { stage } from './dots/stage';
import { Title } from './Title';

const question = (p: number) => p - Math.floor(p / REST);
const isRest = (p: number) => p === REST || p === REST * 2;

/** What the candidate meets at each point of the line. */
function say(p: number): { head: string; text: string } {
  if (p === 0) return { head: 'Ruang tunggu', text: 'Masukkan kode ujian, lengkapi profil, lalu tunggu sampai ujiannya dibuka.' };
  if (p === REST) return { head: 'Istirahat 10 menit', text: 'Sementara kamu minum, tahap berikutnya disiapkan. Benar 8 atau lebih, soalnya naik tingkat. Kurang dari itu, turun.' };
  if (p === REST * 2) return { head: 'Istirahat lagi, 10 menit', text: 'Napas dulu. Tinggal satu tahap, dan tahap ini yang menentukan predikatmu.' };
  if (p === LAST) return { head: 'Selesai', text: 'Begitu hasil dirilis, kamu melihat skor, predikat, dan seberapa baik kamu mengetahui, menerapkan, dan menalar.' };
  const head = `Soal ${question(p)}`;
  if (p < REST) return { head, text: 'Tahap 1. Semua orang mulai dari soal tingkat sedang, jadi mulainya sama rata.' };
  if (p < REST * 2) return { head, text: 'Tahap 2. Jawabanmu tersimpan otomatis. Pindah tab tercatat, dan batasnya tiga kali.' };
  return { head, text: 'Tahap 3. Dua belas soal terakhir, lalu selesai.' };
}

export const ExamFacts: FC = () => {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(false);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const live = useRef(at);
  live.current = at;

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('alur', node, (w, h) => trackShape(w, h, () => live.current));
    const ro = new ResizeObserver(() => setSize([node.clientWidth, node.clientHeight]));
    ro.observe(node);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let begun = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) setRun(false);
      else if (!begun && !still) { begun = true; setRun(true); }
    }, { threshold: 0.6 });
    io.observe(node);
    return () => { off(); ro.disconnect(); io.disconnect(); };
  }, []);

  useEffect(() => {
    if (!run) return;
    if (at >= LAST) { setRun(false); return; }
    const id = setTimeout(() => setAt((v) => Math.min(LAST, v + 1)), at === 0 ? 1600 : isRest(at) ? 3600 : 340);
    return () => clearTimeout(id);
  }, [run, at]);

  const [w, h] = size;
  /** Pressing a question or a break on the line goes straight there. */
  const jump = (e: MouseEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const { beads, rests } = track(w, h);
    const spots = [...beads.map((s, i) => ({ ...s, p: i + 1 + Math.floor(i / 12) })), ...rests.map((s, i) => ({ ...s, p: REST * (i + 1) }))];
    const far = (s: { x: number; y: number }) => Math.hypot(s.x - e.clientX + b.left, s.y - e.clientY + b.top);
    const near = spots.reduce((a, s) => (far(s) < far(a) ? s : a));
    if (far(near) < beads[0].r * 2.4) { setRun(false); setAt(near.p); }
  };
  const now = say(at);
  return (
    <section id="alur" className="ak-facts">
      <Halo tone="lav" turn={90} style={{ width: 'max(420px, 44vw)', left: '-20vw', top: '9vw' }} />
      <Title lines={['Ujian aslinya 36 soal.', 'Tenang, ada *istirahatnya.*']} tone="#1e82ff" />
      <div className="ak-track" ref={box} onClick={jump}>
        {w > 0 && track(w, h).rests.map((r, i) => <span key={i} className="ak-track-rest" style={{ left: r.x, top: r.y }} data-now={at === REST * (i + 1)}>10 menit</span>)}
        {w > 0 && [0, 1, 2].map((s) => {
          const b = track(w, h).beads[s * 12];
          return <span key={s} className="ak-track-stage" style={{ left: b.x - b.r, top: b.y - b.r }} data-now={at > s * REST && at < (s + 1) * REST}>Tahap {s + 1}</span>;
        })}
      </div>
      <div className="ak-walk">
        <div className="ak-walk-bar">
          <button type="button" className="ak-round" onClick={() => { if (at >= LAST) setAt(0); setRun((v) => !v); }}>
            {run ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
            <span className="sr-only">{run ? 'Berhenti' : 'Jalankan ujiannya'}</span>
          </button>
          <input type="range" min={0} max={LAST} value={at} aria-label="Jalani ujiannya dari awal sampai selesai" aria-valuetext={now.head}
            style={{ '--p': at / LAST } as CSSProperties} onChange={(e) => { setRun(false); setAt(Number(e.target.value)); }} />
        </div>
        <div className="ak-walk-say">
          <h3>{now.head}</h3>
          <p>{now.text}</p>
          <Link href="/exam/login" className="ak-btn">Masuk ujian</Link>
        </div>
      </div>
    </section>
  );
};
