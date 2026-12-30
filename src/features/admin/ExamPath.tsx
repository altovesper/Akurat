'use client';

import { CSSProperties, FC, Fragment, ReactNode, useState } from 'react';
import { DOMAINS, NODES, PASS, PATH, type PathNode } from '@/lib/exam-path';
import type { LivePerson } from '@/server/exam-office';

const Fork: FC<{ from: number[]; className: string }> = ({ from, className }) => (
  <svg className={`fork ${className}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {from.map((y) => {
      const step = 25 / from.length;
      return (
        <Fragment key={y}>
          <path d={`M0 ${y} C55 ${y} 45 ${y - step} 100 ${y - step}`} />
          <path className="low" d={`M0 ${y} C55 ${y} 45 ${y + step} 100 ${y + step}`} />
        </Fragment>
      );
    })}
  </svg>
);
interface PathMapProps {
  /** What stands in a node. */
  cell: (node: PathNode) => ReactNode;
  /** Small text at the right of the node's name. */
  end?: (node: PathNode) => ReactNode;
  picked?: PathNode | null;
  onPick?: (node: PathNode) => void;
  /** The waiting room, drawn before the first stage. */
  before?: ReactNode;
  className?: string;
}
/** The adaptive exam itself: from one set of questions to two, then four. Up after eight right answers, down below that. */
export const PathMap: FC<PathMapProps> = ({ cell, end, picked, onPick, before, className = '' }) => (
  <div className={`x-path ${before ? 'gate' : ''} ${className}`}>
    {before && <div className="room0">{before}</div>}
    {([1, 2, 3] as const).map((stage) => (
      <Fragment key={stage}>
        {stage > 1 && <Fork from={stage === 2 ? [50] : [25, 75]} className={`f${stage}`} />}
        <section className={`stage s${stage}`} aria-label={`Tahap ${stage}`}>
          <h3>Tahap {stage}</h3>
          {NODES.filter((n) => PATH[n].stage === stage).map((n) => {
            const inside = (
              <>
                <span className="who">
                  <b>{PATH[n].name}</b>
                  {end && <small>{end(n)}</small>}
                </span>
                {cell(n)}
              </>
            );
            return onPick ? (
              <button key={n} type="button" className="node" aria-pressed={picked === n} onClick={() => onPick(n)}>
                {inside}
              </button>
            ) : (
              <div key={n} className="node">
                {inside}
              </div>
            );
          })}
        </section>
      </Fragment>
    ))}
    <p className="rule">
      <span>Benar {PASS} atau lebih dari 12: naik</span>
      <span>Di bawah {PASS}: turun</span>
    </p>
  </div>
);

/** Four dots for each of the three kinds of thinking. */
export const TwelveDots: FC<{ filled: Record<(typeof DOMAINS)[number], number>; short?: boolean }> = ({ filled, short }) => (
  <span className={`x-twelve ${short ? 'short' : ''}`} aria-hidden="true">
    {DOMAINS.map((d) => (
      <span key={d} className={d}>
        {Array.from({ length: 4 }, (_, i) => (
          <i key={i} className={i < filled[d] ? 'on' : ''} />
        ))}
      </span>
    ))}
  </span>
);

const left = (until: number | null, now: number) => {
  if (!until || !now) return '';
  const s = Math.round((until - now) / 1000);
  return s <= 0 ? 'Waktu habis' : `${Math.floor(s / 60)}.${String(s % 60).padStart(2, '0')}`;
};
export const timeLeft = left;
export const standing = (p: LivePerson) => (p.status === 'waiting' ? 'Di ruang tunggu' : p.status === 'on_break' ? 'Istirahat' : 'Mengerjakan');

/** One dot is one participant, standing where they are at this moment. */
export const LiveMap: FC<{ people: LivePerson[]; now: number; onOpen: (p: LivePerson) => void; gate?: boolean }> = ({ people, now, onOpen, gate }) => {
  const [over, setOver] = useState<LivePerson | null>(null);
  const dots = (list: LivePerson[]) => (
    <span className="x-dots">
      {list.map((p, i) => (
        <button
          key={p.id}
          type="button"
          className={`${p.status === 'on_break' ? 'rest' : p.status === 'waiting' ? 'wait' : ''} ${p.flags.length || p.violations ? 'flag' : ''}`}
          style={{ '--i': i % 12 } as CSSProperties}
          aria-label={`${p.name}, ${standing(p).toLowerCase()}`}
          onPointerEnter={() => setOver(p)}
          onFocus={() => setOver(p)}
          onPointerLeave={() => setOver(null)}
          onBlur={() => setOver(null)}
          onClick={() => onOpen(p)}
        />
      ))}
    </span>
  );
  const waiting = people.filter((p) => p.status === 'waiting');
  const inside = people.filter((p) => p.status !== 'waiting');
  const p = over && people.find((x) => x.id === over.id);
  return (
    <figure className="x-live">
      <PathMap
        before={
          gate || waiting.length ? (
            <>
              <h3>Ruang tunggu</h3>
              <div className="node">
                <span className="who">
                  <b>{waiting.length ? 'Siap mulai' : 'Kosong'}</b>
                  {waiting.length > 0 && <small>{waiting.length} orang</small>}
                </span>
                {dots(waiting)}
              </div>
            </>
          ) : undefined
        }
        cell={(n) => dots(inside.filter((x) => x.node === n))}
        end={(n) => {
          const k = inside.filter((x) => x.node === n).length;
          return k ? `${k} orang` : '';
        }}
      />
      <figcaption>
        {p ? (
          <>
            <b>{p.name}</b>
            <span>
              {standing(p)}
              {p.answered !== null && `, ${p.answered} dari 12 soal terjawab`}
              {p.endsAt && now ? `, ${p.endsAt <= now ? 'waktu habis' : `sisa ${left(p.endsAt, now)}`}` : ''}
            </span>
          </>
        ) : (
          <>
            <span className="key">Mengerjakan</span>
            <span className="key rest">Istirahat</span>
            <span className="key flag">Ada kejadian tidak biasa</span>
            <span>Tekan satu titik untuk membuka pesertanya.</span>
          </>
        )}
      </figcaption>
    </figure>
  );
};
