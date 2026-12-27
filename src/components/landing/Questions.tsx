'use client';

import { FC, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { figureShape } from './dots/shapes';
import { Halo } from './dots/Halo';
import { stage } from './dots/stage';
import { Title } from './Title';

const ASKED: { q: string; a: string }[] = [
  { q: 'Apa bedanya dengan ujian biasa?', a: 'Di ujian biasa semua orang mendapat soal yang sama. Di AKURAT, tahap berikutnya menyesuaikan hasilmu di tahap sebelumnya, jadi soalnya tidak terlalu gampang dan tidak terlalu susah untukmu.' },
  { q: 'Kenapa soalnya jadi lebih sulit?', a: 'Itu kabar baik. Artinya kamu benar 8 atau lebih dari 12 soal di tahap sebelumnya, dan jalurmu naik.' },
  { q: 'Kalau salah, nilainya dikurangi?', a: 'Tidak. Jawab saja semuanya, termasuk yang kamu ragu.' },
  { q: 'Internetku putus di tengah ujian, bagaimana?', a: 'Jawabanmu tersimpan otomatis. Masuk lagi dengan kode ujian yang sama lalu lanjutkan. Waktunya tetap berjalan, jadi sambungkan secepatnya.' },
  { q: 'Token bisa hangus?', a: 'Tidak ada batas waktunya. Token baru terpakai saat kamu ikut ujian. Kalau penyelenggara membatalkan ujiannya, token kembali ke saldomu.' },
  { q: 'Kapan hasil dan sertifikatnya keluar?', a: 'Hasil ditinjau dulu oleh penyelenggara. Setelah dirilis, kamu bisa melihat skor dan predikatmu. Sertifikat menyusul setelah disetujui, dan nomornya bisa diperiksa siapa saja.' },
  { q: 'Bisa dikerjakan di HP?', a: 'Bisa. Untuk ujian, laptop lebih nyaman karena soal dan pilihannya terlihat sekaligus.' },
  { q: 'Bagaimana cara ikut kelas guruku?', a: 'Daftar atau masuk, buka Kelas, lalu ketik kode dari gurumu. Materi, tugas, dan ujiannya langsung muncul.' },
];

/** Asking, thinking, knowing. The mark walks through these while nobody is reading an answer. */
const MARKS = [
  { text: '?', c: '#fec41f', edge: '#c98400' },
  { text: '…', c: '#457cff', edge: '#1c44b0' },
  { text: '!', c: '#5b2be0', edge: '#2d1086' },
  { text: '?', c: '#f0443a', edge: '#9c1c14' },
  { text: '!', c: '#457cff', edge: '#1c44b0' },
];
const MARK_MS = 3200;

export const Questions: FC = () => {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [turn, setTurn] = useState(0);
  const [seen, setSeen] = useState(false);
  const mark = open === null ? turn : 2;
  const live = useRef(mark);
  live.current = mark;
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('faq', node, (w, h) => { const m = MARKS[live.current]; return figureShape(w, h, m.text, m); });
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.5 });
    io.observe(node);
    document.fonts.ready.then(() => stage.refresh('faq'));
    return () => { off(); io.disconnect(); };
  }, []);
  useEffect(() => { stage.refresh('faq'); }, [mark]);
  useEffect(() => {
    if (!seen || open !== null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setTimeout(() => setTurn((v) => (v + 1) % MARKS.length), MARK_MS);
    return () => clearTimeout(id);
  }, [seen, open, turn]);

  return (
    <section id="faq" className="ak-faq">
      <Halo tone="lav" turn={30} style={{ width: 'max(360px, 36vw)', left: '-12vw', bottom: '-6vw' }} />
      <div className="ak-faq-side">
        <Title lines={['Masih ~ragu?~', 'Ini *jawabannya.*']} />
        <div className="ak-faq-mark" ref={box} aria-hidden="true" onClick={() => { setOpen(null); setTurn((v) => (v + 1) % MARKS.length); }} />
      </div>
      <div>
        <ul>
          {ASKED.map((x, i) => (
            <li key={x.q} data-open={open === i}>
              <h3>
                <button type="button" id={`tanya-${i}`} aria-expanded={open === i} aria-controls={`jawab-${i}`} onClick={() => setOpen((o) => (o === i ? null : i))}>
                  {x.q}<Plus size={24} aria-hidden="true" />
                </button>
              </h3>
              <div id={`jawab-${i}`} role="region" aria-labelledby={`tanya-${i}`} className="ak-answer"><p>{x.a}</p></div>
            </li>
          ))}
        </ul>
        <p className="ak-small">Pertanyaanmu tidak ada di sini? Tulis ke <a href="mailto:hello.akurat@gmail.com">hello.akurat@gmail.com</a>.</p>
      </div>
    </section>
  );
};
