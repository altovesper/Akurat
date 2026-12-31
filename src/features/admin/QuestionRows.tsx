'use client';

import { ReactNode, useMemo, useState } from 'react';
import { count } from './format';
import { Pager } from './ui';

const SIZE = 5;
/** Topics shown before the rest is asked for. */
const TOPICS_SHOWN = 10;
interface QuestionRowsProps<T> {
  rows: T[];
  id: (q: T) => string;
  name: (q: T) => string;
  /** The question as a reader sees it, formulas included. */
  stem: (q: T) => ReactNode;
  /** What sorts it: level, topic, use. */
  tags: (q: T) => ReactNode;
  answers?: (q: T) => { all: Array<[string, ReactNode]>; right: string };
  /** Figures at the right. */
  side?: (q: T) => ReactNode;
  actions?: (q: T) => ReactNode;
  onOpen: (q: T) => void;
  empty: ReactNode;
}
/** Questions to read, not cells to scan: each one keeps its formula, its answers and what is known about it together. */
export function QuestionRows<T>({ rows, id, name, stem, tags, answers, side, actions, onOpen, empty }: QuestionRowsProps<T>) {
  const [page, setPage] = useState(0);
  if (!rows.length) return <>{empty}</>;
  const pages = Math.ceil(rows.length / SIZE);
  const at = Math.min(page, pages - 1);
  return (
    <div className="q-list">
      <ol start={at * SIZE + 1}>
        {rows.slice(at * SIZE, (at + 1) * SIZE).map((q, i) => {
          const choices = answers?.(q);
          return (
            <li key={id(q)}>
              <button type="button" className="q-open" aria-label={`Buka soal: ${name(q)}`} onClick={() => onOpen(q)} />
              <span className="q-no">{at * SIZE + i + 1}</span>
              <div className="q-main">
                <div className="q-tags">{tags(q)}</div>
                <div className="q-stem">{stem(q)}</div>
                {choices && (
                  <ul className="q-answers">
                    {choices.all.map(([key, text]) => (
                      <li key={key} className={key === choices.right ? 'on' : ''}>
                        <b>{key}</b>
                        <span>{text}</span>
                        {key === choices.right && <span className="sr">Jawaban benar</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {side && <dl className="q-side">{side(q)}</dl>}
              {actions?.(q) && <div className="q-acts">{actions(q)}</div>}
            </li>
          );
        })}
      </ol>
      <Pager at={at} pages={pages} onGo={setPage}>
        {at * SIZE + 1} sampai {Math.min(rows.length, (at + 1) * SIZE)} dari {count(rows.length)} soal
      </Pager>
    </div>
  );
}

/** Topics beside the list, with how many questions each holds. */
export function TopicList<T>({ rows, topic, value, onChange, name = (t) => t }: { rows: T[]; topic: (row: T) => string; value: string; onChange: (topic: string) => void; name?: (topic: string) => string }) {
  const topics = useMemo(() => {
    const sums = new Map<string, number>();
    rows.forEach((r) => sums.set(topic(r), (sums.get(topic(r)) ?? 0) + 1));
    return Array.from(sums).sort((a, b) => b[1] - a[1]);
    // The way a topic is read does not change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const most = Math.max(1, ...topics.map(([, n]) => n));
  const [whole, setWhole] = useState(false);
  const cut = !whole && topics.length > TOPICS_SHOWN + 2;
  const shown = cut ? topics.filter(([t], i) => i < TOPICS_SHOWN || t === value) : topics;
  return (
    <nav className="q-topics" aria-label="Topik">
      <h3>Topik</h3>
      <button type="button" aria-pressed={!value} onClick={() => onChange('')}>
        <span>Semua topik</span>
        <b>{count(rows.length)}</b>
      </button>
      {shown.map(([t, n]) => (
        <button key={t} type="button" aria-pressed={value === t} onClick={() => onChange(value === t ? '' : t)}>
          <span>{name(t)}</span>
          <b>{count(n)}</b>
          <i style={{ width: `${(n / most) * 100}%` }} />
        </button>
      ))}
      {topics.length > TOPICS_SHOWN + 2 && (
        <button type="button" className="more" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          {cut ? `Lihat ${count(topics.length - shown.length)} topik lain` : 'Ringkas daftar'}
        </button>
      )}
    </nav>
  );
}
