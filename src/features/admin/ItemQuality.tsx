'use client';

import { FC, useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { SchoolInsights } from '@/server/insights';
import type { Verdict } from '@/lib/item-statistics';
import QuestionRenderer from '@/components/shared/QuestionRenderer';
import { SearchBox } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { count, decimal } from './format';
import { VERDICT } from './reading';
import { Bar, Choice, has, Nothing, State, Table, Two } from './ui';

export type Item = SchoolInsights['items'][number];
const EDITOR: Record<string, string> = { question_bank: '/admin/questions', msat_question: '/admin/msat/questions' };
export const plain = (text: string) =>
  text
    .replace(/\$\$?|\*\*|\\(?:mathrm|text|ce)\{([^}]*)\}|!\[[^\]]*\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

export const ItemSheet: FC<{ item: Item }> = ({ item }) => {
  const { close } = useSheet();
  const words = VERDICT[item.verdict];
  const idle = Object.keys(item.options).filter((k) => k !== item.key && (item.picks[k] ?? 0) < item.n * 0.05);
  const total = Object.values(item.picks).reduce((a, b) => a + b, 0) || 1;
  return (
    <SheetFrame
      title={words.name}
      footer={
        <div className="br2">
          {item.bank && item.bank in EDITOR && (
            <Link className="btn" href={`${EDITOR[item.bank]}?buka=${encodeURIComponent(item.id)}`}>
              Perbaiki soal ini
            </Link>
          )}
          <button type="button" className="btn l" onClick={close}>
            Tutup
          </button>
        </div>
      }
    >
      <p>{words.means}</p>
      <p className="p">{words.todo}</p>
      <div className="a-quote">
        <QuestionRenderer content={item.stem} />
      </div>
      <h3>Siapa memilih apa</h3>
      <ul className="a-picks">
        {Object.entries(item.options).map(([k, text]) => {
          const n = item.picks[k] ?? 0;
          return (
            <li key={k} className={k === item.key ? 'key' : ''}>
              <b>{k}</b>
              <span>
                <QuestionRenderer content={text} />
                <i style={{ width: `${(n / total) * 100}%` }} />
              </span>
              <em>
                {decimal((n / total) * 100, 0)}%<small>{count(n)} orang</small>
              </em>
            </li>
          );
        })}
      </ul>
      {idle.length > 0 && item.n >= 15 && <p className="p">Pilihan {idle.join(', ')} hampir tidak pernah dipilih, jadi tidak bekerja sebagai pengecoh.</p>}
      <dl className="a-facts">
        <dt>Tingkat kesukaran (p)</dt>
        <dd>
          {decimal(item.p, 2)}, {decimal(item.p * 100, 0)}% menjawab benar
        </dd>
        <dt>Daya beda (r)</dt>
        <dd>{item.r === null ? 'Belum bisa dihitung' : `${decimal(item.r, 2)}, ${item.r >= 0.4 ? 'sangat baik' : item.r >= 0.3 ? 'baik' : item.r >= 0.2 ? 'cukup' : item.r >= 0 ? 'kurang' : 'terbalik'}`}</dd>
        <dt>Dijawab</dt>
        <dd>{count(item.n)} kali</dd>
        {item.seconds !== null && (
          <>
            <dt>Waktu, median</dt>
            <dd>{item.seconds} detik</dd>
          </>
        )}
        <dt>Letak</dt>
        <dd>{item.place}</dd>
      </dl>
    </SheetFrame>
  );
};

/** Every question by how hard it is and how well it tells people apart. */
const QualityMap: FC<{ items: Item[]; onOpen: (item: Item) => void }> = ({ items, onOpen }) => {
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<Item | null>(null);
  const watcher = useRef<ResizeObserver | null>(null);
  const box = useCallback((node: HTMLDivElement | null) => {
    watcher.current?.disconnect();
    if (!node) return;
    watcher.current = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    watcher.current.observe(node);
  }, []);
  const height = 330;
  const [left, bottom, top] = [44, 48, 12];
  const [low, high] = [-0.5, 0.9];
  const x = (p: number) => left + p * (width - left - 12);
  const y = (r: number) => top + ((high - Math.max(low, Math.min(high, r))) / (high - low)) * (height - bottom - top);
  const drawn = items.filter((i) => i.r !== null && i.verdict !== 'thin');
  return (
    <figure className="a-map">
      <div ref={box} style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="group" aria-label="Peta mutu soal: makin ke kanan makin mudah, makin ke atas makin membedakan">
            <rect x={x(0.2)} y={y(high)} width={x(0.9) - x(0.2)} height={y(0.2) - y(high)} className="fine" rx="8" />
            <text x={x(0.2) + 12} y={y(high) + 22}>
              Soal yang baik
            </text>
            <line x1={left} x2={width - 12} y1={y(0)} y2={y(0)} className="zero" />
            {[-0.4, 0, 0.2, 0.4, 0.8].map((r) => (
              <text key={r} x={left - 9} y={y(r) + 5} textAnchor="end">
                {decimal(r)}
              </text>
            ))}
            {[0, 0.2, 0.5, 0.9].map((p) => (
              <text key={p} x={x(p)} y={height - 27} textAnchor="middle">
                {decimal(p * 100, 0)}%
              </text>
            ))}
            <text x={(left + width) / 2} y={height - 5} textAnchor="middle">
              Yang menjawab benar
            </text>
            <text x={x(0.02)} y={y(low) - 8}>
              Daya beda terbalik: cek kunci
            </text>
            {drawn.map((i) => (
              <circle
                key={i.id}
                cx={x(i.p)}
                cy={y(i.r!)}
                r={over?.id === i.id ? 9 : 6.5}
                fill={VERDICT[i.verdict].color}
                tabIndex={0}
                role="button"
                aria-label={`${VERDICT[i.verdict].name}: ${plain(i.stem).slice(0, 80)}`}
                onPointerEnter={() => setOver(i)}
                onFocus={() => setOver(i)}
                onPointerLeave={() => setOver(null)}
                onBlur={() => setOver(null)}
                onClick={() => onOpen(i)}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(i)}
              />
            ))}
          </svg>
        )}
      </div>
      <figcaption>
        {over ? (
          <>
            <b>{plain(over.stem).slice(0, 110)}</b> {decimal(over.p * 100, 0)}% benar, daya beda {decimal(over.r ?? 0, 2)}.
          </>
        ) : (
          'Satu titik satu soal. Arahkan untuk membaca soalnya, klik untuk melihat pilihan siapa saja yang diambil.'
        )}
      </figcaption>
    </figure>
  );
};

const FILTERS: Array<[Verdict | 'all' | 'fix', string]> = [
  ['fix', 'Perlu diperbaiki'],
  ['good', 'Baik'],
  ['thin', 'Data belum cukup'],
  ['all', 'Semua'],
];
export const ItemQuality: FC<{ items: Item[] }> = ({ items }) => {
  const { open } = useSheet();
  const show = (item: Item) => open(<ItemSheet item={item} />, 'sdg');
  const [filter, setFilter] = useState<Verdict | 'all' | 'fix'>('fix');
  const [query, setQuery] = useState('');
  const fits = useCallback((i: Item, f: typeof filter) => f === 'all' || (f === 'fix' ? ['key', 'hard', 'easy', 'weak'].includes(i.verdict) : i.verdict === f), []);
  const rows = useMemo(() => items.filter((i) => fits(i, filter) && has(query, i.stem, i.place)), [items, filter, query, fits]);
  if (!items.length) return <Nothing title="Belum ada jawaban">Mutu soal dihitung dari jawaban yang sudah dikumpulkan.</Nothing>;
  return (
    <>
      <QualityMap items={items} onOpen={show} />
      <Bar>
        <Choice label="Mutu soal" value={filter} onChange={(v) => setFilter(v)} options={FILTERS.map(([k, name]) => [k, name, items.filter((i) => fits(i, k)).length] as const)} />
        <SearchBox value={query} onChange={setQuery} label="Cari isi soal" />
      </Bar>
      <Table
        key={filter}
        label="Mutu setiap soal"
        rows={rows}
        id={(i) => i.id}
        onOpen={show}
        size={5}
        empty={<Nothing title={query ? 'Tidak ada soal yang cocok' : filter === 'fix' ? 'Tidak ada soal yang perlu diperbaiki' : 'Belum ada soal di sini'} />}
        columns={[
          { key: 'soal', label: 'Soal', wide: true, cell: (i) => <Two sub={i.place}>{plain(i.stem).slice(0, 120)}</Two> },
          { key: 'mutu', label: 'Mutu', cell: (i) => <State tone={VERDICT[i.verdict].tone}>{VERDICT[i.verdict].name}</State>, sort: (i) => VERDICT[i.verdict].name },
          { key: 'p', label: 'Benar', align: 'right', sort: (i) => i.p, cell: (i) => `${decimal(i.p * 100, 0)}%` },
          { key: 'r', label: 'Daya beda', align: 'right', sort: (i) => i.r, cell: (i) => (i.r === null ? 'Belum ada' : decimal(i.r, 2)) },
          { key: 'n', label: 'Dijawab', align: 'right', extra: true, sort: (i) => i.n, cell: (i) => count(i.n) },
          { key: 'ms', label: 'Waktu', align: 'right', extra: true, sort: (i) => i.seconds, cell: (i) => (i.seconds === null ? 'Belum ada' : `${i.seconds} dtk`) },
        ]}
      />
    </>
  );
};
