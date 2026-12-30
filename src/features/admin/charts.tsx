'use client';

import { CSSProperties, FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { Summary } from '@/lib/item-statistics';
import { count, decimal } from './format';

/** The size of a box, so dots keep their size on every screen. */
function useBox(): [(node: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const watcher = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    watcher.current?.disconnect();
    if (!node) return;
    watcher.current = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    watcher.current.observe(node);
  }, []);
  return [ref, width];
}
const DAY = 86_400_000;
const dayName = (iso: string, back: number, style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('id-ID', { ...style, timeZone: 'UTC' }).format(Date.parse(`${iso}T00:00:00Z`) - back * DAY);

/* ---------- one dot is one event ---------- */

export interface DaySeries {
  key: string;
  label: string;
  /** One word for the thing, used in the readout. */
  one: string;
  color: string;
  values: number[];
}
/** Days from left to right; in every day one dot for each thing that happened. */
export const DotDays: FC<{ today: string; series: DaySeries[]; height?: number }> = ({ today, series, height = 260 }) => {
  const [box, width] = useBox();
  const [over, setOver] = useState<number | null>(null);
  const days = series[0]?.values.length ?? 0;
  const totals = Array.from({ length: days }, (_, d) => series.reduce((sum, s) => sum + s.values[d], 0));
  const most = Math.max(1, ...totals);
  const slot = width / Math.max(1, days);
  // Dots as large as the busiest day allows, side by side when a day is wide enough.
  let side = 1;
  let step = 0;
  for (let k = 1; k <= 6; k++) {
    const size = Math.min((slot - (days > 40 ? 1 : 5)) / k, height / Math.ceil(most / k), 15);
    if (size > step + 0.4) [side, step] = [k, size];
  }
  const each = step < 3.4 ? Math.ceil(3.4 / Math.max(step, 0.1)) : 1;
  if (each > 1) step = Math.min(slot - 1, height / Math.ceil(most / each), 6);
  const r = step * 0.41;
  const label = Math.max(1, Math.ceil(84 / Math.max(slot, 1)));
  const shown = over ?? days - 1;
  return (
    <figure className="a-days">
      <figcaption>
        <b>{over === null ? 'Hari ini' : dayName(today, days - 1 - shown, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
        {series.map((s) => (
          <span key={s.key}>
            {count(s.values[shown] ?? 0)} {s.one}
          </span>
        ))}
        {each > 1 && <span>Satu titik {each} kejadian</span>}
      </figcaption>
      <div ref={box} style={{ height: height + 30 }} onPointerLeave={() => setOver(null)}>
        {width > 0 && (
          <svg width={width} height={height + 30} aria-hidden="true">
            {totals.map((_, d) => {
              const x0 = d * slot + (slot - side * step) / 2;
              let i = 0;
              return (
                <g key={d} className="day" style={{ '--d': d } as CSSProperties}>
                  <rect x={d * slot} width={slot} height={height + 6} className={over === d ? 'on' : ''} onPointerEnter={() => setOver(d)} onPointerDown={() => setOver(d)} />
                  <g className="fall">
                    {series.flatMap((s) =>
                      Array.from({ length: Math.ceil(s.values[d] / each) }, () => {
                        const n = i++;
                        return <circle key={n} cx={x0 + (n % side) * step + step / 2} cy={height - Math.floor(n / side) * step - step / 2} r={r} fill={s.color} />;
                      })
                    )}
                  </g>
                </g>
              );
            })}
            <line x1="0" x2={width} y1={height + 3} y2={height + 3} />
            {totals.map((_, d) => {
              const back = days - 1 - d;
              if (back % label) return null;
              return (
                <text key={d} x={Math.min(width - 2, d * slot + slot / 2)} y={height + 23} textAnchor={back === 0 && slot < 60 ? 'end' : 'middle'} className={back === 0 ? 'now' : ''}>
                  {back === 0 ? 'Hari ini' : dayName(today, back, { day: 'numeric', month: 'short' })}
                </text>
              );
            })}
          </svg>
        )}
      </div>
      <table className="sr">
        <caption>Kejadian per hari</caption>
        <tbody>
          {totals.map((_, d) => (
            <tr key={d}>
              <th>{dayName(today, days - 1 - d, { day: 'numeric', month: 'long' })}</th>
              {series.map((s) => (
                <td key={s.key}>
                  {s.values[d]} {s.one}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
};

/* ---------- one dot is one person ---------- */

const BANDS = 10;
/** Scores in ten columns, one dot for each person. Under them a strip shows where half of the people are, on the same scale. */
export const DotScores: FC<{ scores: number[]; summary: Summary; color: string; height?: number; people?: string }> = ({ scores, summary: s, color, height = 236, people = 'orang' }) => {
  const [box, width] = useBox();
  const [over, setOver] = useState<number | null>(null);
  const piles = new Array<number>(BANDS).fill(0);
  scores.forEach((v) => piles[Math.min(BANDS - 1, Math.floor(v / BANDS))]++);
  const most = Math.max(...piles, 1);
  const slot = width / BANDS;
  const gap = width > 640 ? 10 : 4;
  const inner = slot - gap * 2 - 6;
  // As many dots side by side as keep them round, large and inside the column.
  let [side, step] = [1, 0];
  for (let k = 1; k <= 14; k++) {
    const size = Math.min(inner / k, (height - 40) / Math.ceil(most / k), 17);
    if (size > step + 0.3) [side, step] = [k, size];
  }
  const each = step < 4 ? Math.ceil(4 / Math.max(step, 0.1)) : 1;
  if (each > 1) {
    step = 5.5;
    side = Math.max(1, Math.floor(inner / step));
  }
  const x = (v: number) => (v / 100) * width;
  const base = height + 8;
  const strip = base + 52;
  const words = (b: number) => `${b * BANDS} sampai ${b === BANDS - 1 ? 100 : b * BANDS + 9}`;
  const meanRight = s.mean >= s.median;
  return (
    <figure className="a-scores">
      <div ref={box} style={{ height: strip + 62 }} onPointerLeave={() => setOver(null)}>
        {width > 0 && (
          <svg width={width} height={strip + 62} role="img" aria-label={`Sebaran nilai ${s.n} ${people}. Rata-rata ${decimal(s.mean)}, median ${decimal(s.median)}, simpangan baku ${decimal(s.sd)}.`}>
            {piles.map((n, b) => {
              const wide = Math.min(side, Math.max(1, Math.ceil(n / each)));
              const left = b * slot + (slot - wide * step) / 2;
              const rows = Math.ceil(n / each / side);
              return (
                <g key={b} className={over === b ? 'on' : ''} onPointerEnter={() => setOver(b)} onPointerDown={() => setOver(b)}>
                  <rect className="lane" x={b * slot + gap / 2} width={slot - gap} y={0} height={height} rx={10} />
                  {Array.from({ length: Math.ceil(n / each) }, (_, i) => (
                    <circle key={i} cx={left + (i % side) * step + step / 2} cy={height - 7 - Math.floor(i / side) * step - step / 2} r={step * 0.42} fill={color} />
                  ))}
                  <text className={n ? 'sum' : ''} x={b * slot + slot / 2} y={Math.min(height - 12, height - 16 - rows * step)} textAnchor="middle">
                    {n || ''}
                  </text>
                </g>
              );
            })}
            {Array.from({ length: BANDS + 1 }, (_, i) => i * BANDS)
              .filter((v) => width > 420 || v % 20 === 0)
              .map((v) => (
                <text key={v} x={x(v)} y={base + 14} textAnchor={v === 0 ? 'start' : v === 100 ? 'end' : 'middle'}>
                  {v}
                </text>
              ))}
            <line className="reach" x1={x(s.min)} x2={x(s.max)} y1={strip} y2={strip} />
            <rect className="half" x={x(s.q1)} width={Math.max(3, x(s.q3) - x(s.q1))} y={strip - 11} height={22} rx={6} fill={color} />
            <line className="median" x1={x(s.median)} x2={x(s.median)} y1={strip - 16} y2={strip + 16} />
            <circle className="mean" cx={x(s.mean)} cy={strip} r={6} />
            <text x={Math.min(width - 90, Math.max(90, x(s.median))) + (meanRight ? -8 : 8)} y={strip + 38} textAnchor={meanRight ? 'end' : 'start'}>
              Median {decimal(s.median)}
            </text>
            <text className="now" x={Math.min(width - 90, Math.max(90, x(s.mean))) + (meanRight ? 8 : -8)} y={strip + 38} textAnchor={meanRight ? 'start' : 'end'}>
              Rata-rata {decimal(s.mean)}
            </text>
          </svg>
        )}
      </div>
      <figcaption>
        {over === null
          ? `Satu titik ${each > 1 ? `${each} ${people}` : `satu ${people}`}. Balok di bawahnya memuat separuh ${people} yang nilainya di tengah, dan garisnya memanjang dari nilai terendah sampai tertinggi.`
          : `${count(piles[over])} ${people} (${decimal((piles[over] / Math.max(1, s.n)) * 100, 0)}%) bernilai ${words(over)}.`}
      </figcaption>
    </figure>
  );
};

export interface Zone {
  /** Where this zone ends on the scale. */
  to: number;
  name: string;
  tone: 'bad' | 'wait' | 'ok' | 'best';
}
/** One value on a scale that is cut into named zones, so a reader sees at once whether it is good. */
export const Scale: FC<{ label: string; value: number; max: number; zones: Zone[]; shown: string }> = ({ label, value, max, zones, shown }) => {
  const here = zones.findIndex((z) => value <= z.to);
  return (
    <div className="a-scale" role="img" aria-label={`${label} ${shown}, ${zones[here]?.name ?? ''}`}>
      <span className="track">
        {zones.map((z, i) => (
          <i key={z.name} className={`${z.tone} ${i === here ? 'here' : ''}`} style={{ flexGrow: z.to - (zones[i - 1]?.to ?? 0) }} />
        ))}
        <u style={{ left: `${Math.min(100, (value / max) * 100)}%` }} />
      </span>
      <span className="names">
        {zones.map((z, i) => (
          <small key={z.name} className={i === here ? 'here' : ''} style={{ flexGrow: z.to - (zones[i - 1]?.to ?? 0) }}>
            {z.name}
          </small>
        ))}
      </span>
    </div>
  );
};

/* ---------- parts of a whole ---------- */

export interface Share {
  label: string;
  value: number;
  color: string;
  note?: ReactNode;
}
/** Rows of twenty dots; each filled dot is five percent. */
export const DotRows: FC<{ items: Share[]; total?: number; unit?: string }> = ({ items, total, unit = '' }) => {
  const sum = total ?? items.reduce((all, i) => all + i.value, 0);
  return (
    <ul className="a-rows">
      {items.map((i) => {
        const share = sum ? i.value / sum : 0;
        return (
          <li key={i.label}>
            <b>{i.label}</b>
            <span className="dots" aria-hidden="true">
              {Array.from({ length: 20 }, (_, n) => (
                <i key={n} style={{ background: n < Math.round(share * 20) || (n === 0 && i.value > 0) ? i.color : undefined }} />
              ))}
            </span>
            <span className="num">
              {count(i.value)}
              {unit}
              {!unit && <small>{decimal(share * 100, 0)}%</small>}
            </span>
            {i.note && <small className="note">{i.note}</small>}
          </li>
        );
      })}
    </ul>
  );
};
/** A tiny strip that shows where most people of one exam ended up. */
export const Spread: FC<{ summary: Summary; color: string }> = ({ summary: s, color }) => (
  <span className="a-spread" role="img" aria-label={`Separuh di antara ${decimal(s.q1)} dan ${decimal(s.q3)}, median ${decimal(s.median)}`}>
    <i style={{ left: `${s.min}%`, right: `${100 - s.max}%` }} />
    <u style={{ left: `${s.q1}%`, right: `${100 - s.q3}%`, background: color }} />
    <b style={{ left: `${s.median}%` }} />
  </span>
);
/** Nine dots, some of them lit: the sign of a menu group. */
export const Sign: FC<{ lit: number[] }> = ({ lit }) => (
  <span className="a-sign" aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) => (
      <i key={i} className={lit.includes(i) ? 'on' : ''} />
    ))}
  </span>
);
export function useSeen(): [(node: HTMLElement | null) => void, boolean] {
  const [seen, setSeen] = useState(false);
  const watcher = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => watcher.current?.disconnect(), []);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    watcher.current = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true));
    watcher.current.observe(node);
  }, []);
  return [ref, seen];
}
