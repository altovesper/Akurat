'use client';

import { FC, useEffect, useRef, useState } from 'react';
import { Halo } from './dots/Halo';
import { sheetShape } from './dots/shapes';
import { stage } from './dots/stage';
import { Title } from './Title';
import { readUnderstanding, UNDERSTANDING } from './understanding';

type Row = [topic: string, right: string, sure: boolean];
/** Two fictional students, five topics, three linked questions each: B right, S wrong. Both end on 9 of 15. */
const PAIR: { name: string; rows: Row[]; verdict: string }[] = [
  {
    name: 'Naya',
    rows: [['Stoikiometri', 'BBB', true], ['Larutan', 'BSS', false], ['Ikatan kimia', 'BSS', false], ['Redoks', 'BBB', true], ['Kesetimbangan', 'BSS', false]],
    verdict: 'Tiga topiknya cuma tebakan yang kebetulan kena. Minta Naya menjelaskan jawabannya dengan kata-katanya sendiri.',
  },
  {
    name: 'Bagas',
    rows: [['Stoikiometri', 'BBB', true], ['Larutan', 'SSS', true], ['Ikatan kimia', 'BBB', true], ['Redoks', 'SSS', true], ['Kesetimbangan', 'BBB', true]],
    verdict: 'Dua topik salah semua, padahal ia yakin benar. Bagas tidak perlu lebih banyak hafalan, tapi konsepnya perlu diluruskan.',
  },
];
const SHEETS = PAIR.map((p) => {
  const rows = p.rows.map(([topic, right, sure]) => {
    const marks = right.split('').map((c) => c === 'B');
    return { topic, marks, u: UNDERSTANDING[readUnderstanding(marks, sure)] };
  });
  const hit = rows.flatMap((r) => r.marks).filter(Boolean).length;
  return { ...p, rows, score: Math.round((hit / 15) * 100) };
});

export const ClassReading: FC = () => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef(open);
  live.current = open;
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('guru', node, () => sheetShape(node, live.current));
    document.fonts.ready.then(() => stage.refresh('guru'));
    return off;
  }, []);
  useEffect(() => { stage.refresh('guru'); }, [open]);

  return (
    <section id="guru" className="ak-read">
      <Halo tone="rose" turn={200} style={{ width: 'max(420px, 42vw)', right: '-10vw', top: '-6vw' }} />
      <Halo tone="blue" turn={-20} style={{ width: 'max(300px, 28vw)', left: '-8vw', bottom: '4vw' }} />
      <div className="ak-read-text">
        <Title lines={['Sama-sama ~60.~', 'Masalahnya *beda.*']} tone="#f0443a" />
        <p>Nilai berhenti di angka. Di ujian kelas, tiap topik diuji tiga soal yang saling menyambung, lalu ditanya: yakin atau tidak? Dari situ guru tahu siapa yang menebak dan siapa yang salah paham.</p>
        <button type="button" className="ak-btn" aria-pressed={open} onClick={() => setOpen((v) => !v)}>{open ? 'Kembali ke nilainya' : 'Buka jawabannya'}</button>
        <p className="ak-small">{open ? 'Satu lingkaran, satu soal. Centang berarti benar.' : 'Nama siswa dan guru di halaman ini karangan.'}</p>
      </div>
      <div className="ak-sheets" ref={box} data-open={open}>
        {SHEETS.map((s) => (
          <article key={s.name} className="ak-sheet">
            <h3>{s.name}</h3>
            <div className="ak-sheet-in">
              <div className="ak-sheet-score" data-score={s.score} aria-hidden={open}><span className="sr-only">Nilai {s.score}</span></div>
              <ul aria-hidden={!open}>
                {s.rows.map((r) => (
                  <li key={r.topic}>
                    <span>{r.topic}</span>
                    <span aria-hidden="true">{r.marks.map((m, i) => <i key={i} data-cell={m ? '#2f6bff' : r.u.color} data-right={m} />)}</span>
                    <b>{r.u.name}</b>
                  </li>
                ))}
              </ul>
            </div>
            <p aria-live="polite">{open ? s.verdict : `${s.score} dari 100. Dari angka ini saja, ${s.name} kelihatan sama dengan ${s.name === 'Naya' ? 'Bagas' : 'Naya'}.`}</p>
          </article>
        ))}
      </div>
    </section>
  );
};
