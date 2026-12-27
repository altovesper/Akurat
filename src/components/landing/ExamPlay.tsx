'use client';

import { FC, useEffect, useRef, useState } from 'react';
import { ArrowDown, Check, X } from 'lucide-react';
import { Halo } from './dots/Halo';
import { roadShape, stops } from './dots/road';
import { stage } from './dots/stage';
import { DEMO_QUESTIONS, LEVEL_NAME, nextLevel, PREDIKAT, rankOf } from './route-demo';
import { Title } from './Title';

/** Level of the question waiting at stops 0 to 6. */
const LEVELS = ['sedang', 'sulit', 'mudah', 'sulit', 'sedang', 'sedang', 'mudah'];

export const ExamPlay: FC<{ answers: boolean[]; setAnswers: (a: boolean[]) => void }> = ({ answers, setAnswers }) => {
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [choice, setChoice] = useState<number | null>(null);
  const live = useRef(answers);
  live.current = answers;

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const off = stage.register('ujian', node, (w, h) => roadShape(w, h, live.current));
    const ro = new ResizeObserver(() => setSize([node.clientWidth, node.clientHeight]));
    ro.observe(node);
    return () => { off(); ro.disconnect(); };
  }, []);
  useEffect(() => { stage.refresh('ujian', 'calm'); }, [answers]);

  const [w, h] = size;
  const done = answers.length === 3 && choice === null;
  const step = choice === null ? answers.length : answers.length - 1;
  const before = answers.slice(0, step);
  const level = nextLevel(before);
  const q = DEMO_QUESTIONS[`${Math.min(step, 2)}-${level}`];
  const rank = answers.length === 3 ? rankOf(answers) : -1;

  const pick = (i: number) => {
    if (choice !== null) return;
    setChoice(i);
    setAnswers([...answers, i === q.right]);
  };
  const forward = () => { setChoice(null); requestAnimationFrame(() => card.current?.focus({ preventScroll: true })); };

  return (
    <section id="ujian" className="ak-exam">
      <Halo tone="blue" turn={200} style={{ width: 'max(420px, 46vw)', right: '-20vw', top: '6vh' }} />
      <Halo tone="sun" turn={-60} style={{ width: 'max(200px, 22vw)', left: '-8vw', bottom: '-4vw' }} />
      {done ? <Title key="done" lines={['Jalurmu sekarang', 'sudah *berwarna.*']} /> : <Title key="play" lines={['Jalurmu ~masih polos.~', 'Kamu yang *mewarnai.*']} />}
      <div className="ak-road" ref={box}>
        {w > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {stops(w, h).map((s, i) => (i > 6
              ? <text key={i} x={s.x + s.r * 1.75} y={s.y} dy=".35em" data-on={rank === 11 - i && done}>{PREDIKAT[11 - i]}</text>
              : <text key={i} className="ak-road-level" x={s.x} y={s.y + s.r * 1.3} dy="1em" textAnchor="middle">{LEVELS[i]}</text>))}
          </svg>
        )}
      </div>

      <div className="ak-card" ref={card} tabIndex={-1} aria-live="polite">
        {done ? (
          <>
            <p>{answers.filter(Boolean).length} dari 3 benar, dan jalurmu sampai di</p>
            <h3 className="ak-rank">{PREDIKAT[rank]}</h3>
            <p>{rank === 4 ? 'Ini predikat tertinggi.' : 'Coba jawab berbeda, dan jalurnya akan berbelok ke tempat lain.'} Predikat ini sudah tertulis di sertifikat di bawah.</p>
            <div className="ak-row">
              <a href="#sertifikat" className="ak-btn">Lihat sertifikatnya <ArrowDown size={20} aria-hidden="true" /></a>
              <button type="button" className="ak-btn ak-btn-soft" onClick={() => setAnswers([])}>Ulangi</button>
            </div>
          </>
        ) : (
          <>
            <p>Soal {step + 1} dari 3, tingkat {LEVEL_NAME[level]}</p>
            <h3>{q.ask}</h3>
            <p className="ak-given">{q.given ?? 'Garam larut sempurna di air'}</p>
            <div className="ak-options">
              {q.options.map((o, i) => {
                const mark = choice === null ? '' : i === q.right ? 'right' : i === choice ? 'wrong' : 'rest';
                return (
                  <button key={`${step}${level}${o}`} type="button" data-mark={mark} aria-disabled={choice !== null} onClick={() => pick(i)}>
                    <i aria-hidden="true">{mark === 'right' ? <Check size={18} strokeWidth={3} /> : mark === 'wrong' ? <X size={18} strokeWidth={3} /> : 'ABCD'[i]}</i>
                    {o}
                    {mark === 'right' && <span className="sr-only">, jawaban benar</span>}
                    {mark === 'wrong' && <span className="sr-only">, jawabanmu</span>}
                  </button>
                );
              })}
            </div>
            <div className="ak-why">
              {choice === null ? (
                <p>{step === 0 ? 'Jawab dulu, nanti jalurnya terbuka.' : 'Jawabanmu menentukan ke mana jalurnya berbelok.'}</p>
              ) : (
                <>
                  <p><b data-right={choice === q.right}>{choice === q.right ? 'Benar.' : 'Belum tepat.'}</b> {q.why}</p>
                  <button type="button" className="ak-btn" onClick={forward}>
                    {answers.length === 3 ? 'Lihat hasilku' : `Lanjut ke soal ${LEVEL_NAME[nextLevel(answers)]}`}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
