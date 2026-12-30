'use client';

import { FC, useEffect, useMemo, useState } from 'react';
import type { OfficeExam } from '@/server/exam-office';
import { Icon } from '@/features/classroom/ui/icons';
import { SearchBox } from '@/features/classroom/ui/kit';
import { count, dayClock, decimal } from './format';
import { examState } from './exam-state';
import { Choice, has, State } from './ui';

const SIZE = 4;
type Look = 'all' | 'open' | 'soon' | 'done';
const inside = (e: OfficeExam) => e.waiting + e.working + e.resting;
const lookOf = (e: OfficeExam, now: number): Look => {
  const tone = examState(e, now)[1];
  return inside(e) || tone === 'ok' ? 'open' : tone === 'wait' ? 'soon' : 'done';
};
/** Exams with people inside come first, then what is open, what is next, and what is over. */
export const byUrgency = (exams: OfficeExam[], now: number) => {
  const rank = (e: OfficeExam) => (inside(e) ? 0 : 1 + ['open', 'soon', 'done'].indexOf(lookOf(e, now)));
  return [...exams].sort((a, b) => rank(a) - rank(b) || inside(b) - inside(a) || (b.opens ?? b.created ?? 0) - (a.opens ?? a.created ?? 0));
};

interface ExamPickerProps {
  exams: OfficeExam[];
  now: number;
  value: string;
  onChange: (id: string) => void;
  title: string;
  /** Results may be read for every exam at once. */
  all?: { note: string };
  /** Figures of a finished exam instead of who is inside. */
  results?: boolean;
}
/** Which exam the page is about, chosen from a few at a time. */
export const ExamPicker: FC<ExamPickerProps> = ({ exams, now, value, onChange, title, all, results }) => {
  const [query, setQuery] = useState('');
  const [look, setLook] = useState<Look>('all');
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => byUrgency(exams, now), [exams, now]);
  const list = sorted.filter((e) => (look === 'all' || lookOf(e, now) === look) && has(query, e.title, e.code));
  const room = all ? SIZE - 1 : SIZE;
  const pages = Math.max(1, Math.ceil(list.length / room));
  const at = Math.min(page, pages - 1);
  // The chosen exam is on the page that opens first.
  useEffect(() => {
    const i = sorted.findIndex((e) => e.id === value);
    if (i >= 0) setPage(Math.floor(i / room));
    // Only when the page opens: later the admin turns the pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = (k: Look) => sorted.filter((e) => lookOf(e, now) === k).length;
  return (
    <section className="a-part a-exams">
      <div className="a-parthead">
        <h2>{title}</h2>
        <SearchBox value={query} onChange={(v) => (setQuery(v), setPage(0))} label="Cari judul atau kode" />
        <Choice
          label="Keadaan ujian"
          value={look}
          onChange={(v) => (setLook(v), setPage(0))}
          options={[
            ['all', 'Semua', exams.length],
            ['open', 'Dibuka', n('open')],
            ['soon', 'Terjadwal', n('soon')],
            ['done', 'Selesai', n('done')],
          ]}
        />
        <div className="a-turn">
          <span>
            {at + 1} dari {pages}
          </span>
          <button type="button" className="a-ico" aria-label="Ujian sebelumnya" disabled={!at} onClick={() => setPage(at - 1)}>
            <Icon name="left" />
          </button>
          <button type="button" className="a-ico" aria-label="Ujian berikutnya" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
            <Icon name="right" />
          </button>
        </div>
      </div>
      <div className="a-partbody">
        {all && (
          <button type="button" className="all" aria-pressed={value === 'all'} onClick={() => onChange('all')}>
            <b>Semua ujian</b>
            <small>{all.note}</small>
          </button>
        )}
        {list.slice(at * room, (at + 1) * room).map((e) => {
          const [state, tone] = examState(e, now);
          const k = inside(e);
          return (
            <button key={e.id} type="button" aria-pressed={value === e.id} onClick={() => onChange(e.id)}>
              <span className="up">
                <State tone={k ? 'ok' : tone}>{k ? `${count(k)} di dalam` : state}</State>
                <code>{e.code}</code>
              </span>
              <b>{e.title}</b>
              <small>
                {results
                  ? `${count(e.done)} selesai${e.mean === null ? '' : `, rata-rata ${decimal(e.mean)}`}`
                  : e.opens
                    ? `${e.opens > now ? 'Mulai' : 'Dibuka'} ${dayClock(e.opens)}`
                    : e.done
                      ? `${count(e.done)} sudah selesai`
                      : 'Bisa masuk kapan saja'}
              </small>
            </button>
          );
        })}
        {!list.length && <p className="none">Tidak ada ujian yang cocok. Ubah kata carinya atau pilih Semua.</p>}
      </div>
    </section>
  );
};
