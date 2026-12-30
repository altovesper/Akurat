'use client';

import { FC, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { describeFlag, filterAnomalies, reviewState, sortAnomalies, type AnomalyItem, type ReviewState, type Severity } from '@/lib/anomaly';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { count, dayClock } from '../format';
import { Bar, Choice, Loading, Nothing, Page, Pick, State, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';
import { flagWords, useAttempt } from './ExamLive';

const WEIGHT: Record<Severity, [string, 'bad' | 'wait' | 'off']> = { high: ['Berat', 'bad'], medium: ['Sedang', 'wait'], low: ['Ringan', 'off'] };
const VERDICT: Record<ReviewState, [string, 'bad' | 'wait' | 'off']> = { pending: ['Belum ditinjau', 'wait'], confirmed: ['Melanggar', 'bad'], dismissed: ['Wajar', 'off'] };
/** The rule behind each mark, so the decision rests on what was measured. */
const RULE: Array<[RegExp, string]> = [
  [/^PERFECT_FAST/, 'Kedua belas jawaban benar, dengan rata-rata di bawah 10 detik per soal.'],
  [/^TOO_FAST/, 'Rata-rata di bawah 5 detik per soal, padahal 8 atau lebih jawabannya benar.'],
  [/^SUDDEN_DROP/, 'Dari 10 atau lebih jawaban benar menjadi paling banyak 3 di tahap berikutnya.'],
  [/^LATE_SUBMIT/, 'Jawaban diterima setelah waktu tahap itu habis.'],
  [/^TERMINATED_TAB/, 'Pindah tab atau aplikasi tiga kali, jadi ujiannya berhenti sendiri.'],
  [/^TERMINATED_BY_ADMIN/, 'Admin menghentikan ujian ini.'],
  [/^SESSION_TIMEOUT/, 'Peserta tidak menyelesaikan ujian sampai batas waktu keseluruhan.'],
];

const Review: FC<{ item: AnomalyItem; onDone: () => void }> = ({ item, onDone }) => {
  const { call, act } = useAdmin();
  const { close } = useSheet();
  const ask = useAsk();
  const attempt = useAttempt(onDone);
  const state = reviewState(item.review);
  const decide = async (verdict: 'dismissed' | 'confirmed' | 'reopen', note = '') => {
    const said = { dismissed: 'Dinyatakan wajar', confirmed: 'Dinyatakan melanggar', reopen: 'Dibuka lagi untuk ditinjau' }[verdict];
    if (await act(() => call(`/api/admin/msat/anomalies/${item.id}`, { method: 'PATCH', body: { verdict, note } }), said)) (close(), onDone());
  };
  const confirm = async () => {
    const note = await ask({
      title: `${item.studentName} melanggar?`,
      body: 'Keputusan ini hanya dicatat. Nilainya tetap ada sampai kamu membatalkan pengerjaannya.',
      yes: 'Nyatakan melanggar',
      danger: true,
      reason: { label: 'Apa yang kamu temukan?', least: 5, placeholder: 'Misalnya: 12 jawaban benar dalam satu menit' },
    });
    if (note) await decide('confirmed', note);
  };
  return (
    <SheetFrame
      title={item.studentName}
      footer={
        <div className="br2">
          {state === 'pending' ? (
            <>
              <button type="button" className="btn" onClick={() => void decide('dismissed')}>
                Wajar
              </button>
              <button type="button" className="btn l" onClick={() => void confirm()}>
                Melanggar
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn l" onClick={() => void decide('reopen')}>
                Tinjau lagi
              </button>
              <TextButton danger onClick={() => void attempt.cancel({ id: item.id, examId: item.examId, name: item.studentName })}>
                Batalkan pengerjaan
              </TextButton>
            </>
          )}
        </div>
      }
    >
      <ul className="x-now">
        {item.flags.map((f) => (
          <li key={f}>
            <div>
              <b>{flagWords(f)}</b>
              <small>{RULE.find(([r]) => r.test(f))?.[1]}</small>
            </div>
            <State tone={WEIGHT[describeFlag(f).severity][1]}>{WEIGHT[describeFlag(f).severity][0]}</State>
          </li>
        ))}
      </ul>
      <dl className="a-facts a-gaptop">
        <dt>Ujian</dt>
        <dd>
          <Link className="lk" href={`/admin/msat/${item.examId}`} onClick={close}>
            {item.examTitle}
          </Link>
        </dd>
        <dt>Selesai</dt>
        <dd>{item.completedAtMs ? dayClock(item.completedAtMs) : 'Masih mengerjakan'}</dd>
        <dt>Keputusan</dt>
        <dd>
          {VERDICT[state][0]}
          {item.review?.note && `: ${item.review.note}`}
        </dd>
      </dl>
      {state === 'pending' && <p className="p a-gaptop">Tanda ini petunjuk, bukan bukti. Peserta yang memang mahir juga bisa menjawab cepat.</p>}
    </SheetFrame>
  );
};

export const ExamFlags: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ items: AnomalyItem[]; exams: Array<{ id: string; title: string }> }>('/api/admin/msat/anomalies', { refreshInterval: 30_000 });
  const params = useSearchParams();
  const { open } = useSheet();
  const [state, setState] = useState<ReviewState | 'all'>('pending');
  const [severity, setSeverity] = useState<Severity | 'all'>('all');
  const [examId, setExamId] = useState(params.get('ujian') ?? '');
  const [query, setQuery] = useState('');
  const items = useMemo(() => data?.items ?? [], [data]);
  const rows = useMemo(() => sortAnomalies(filterAnomalies(items, { state, severity, examId: examId || undefined, query })), [items, state, severity, examId, query]);
  const n = (s: ReviewState) => items.filter((i) => reviewState(i.review) === s).length;
  const refresh = () => void mutate();
  return (
    <Page
      title="Perlu ditinjau"
      about="Sesi AKURAT Exam yang polanya tidak biasa. Lihat apa yang tercatat, lalu putuskan wajar atau melanggar."
      facts={
        data && [
          { label: 'Belum ditinjau', value: count(n('pending')), tone: n('pending') ? 'warn' : undefined, note: n('pending') ? 'hasilnya menunggu keputusanmu' : 'semua sudah diputuskan' },
          { label: 'Diputuskan wajar', value: count(n('dismissed')) },
          { label: 'Diputuskan melanggar', value: count(n('confirmed')) },
        ]
      }
    >
      {!data ? (
        error ? (
          <Trouble onRetry={refresh} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari peserta atau ujian" />
            <Choice
              label="Keputusan"
              value={state}
              onChange={(v) => setState(v)}
              options={[
                ['pending', 'Belum ditinjau', n('pending')],
                ['confirmed', 'Melanggar', n('confirmed')],
                ['dismissed', 'Wajar', n('dismissed')],
                ['all', 'Semua', items.length],
              ]}
            />
          </Bar>
          <Bar>
            <Pick label="Ujian" value={examId} onChange={(v) => setExamId(v)} options={[['', 'Semua ujian'], ...data.exams.map((e) => [e.id, e.title] as const)]} />
            <Pick
              label="Bobot"
              value={severity}
              onChange={(v) => setSeverity(v)}
              options={[
                ['all', 'Semua'],
                ['high', 'Berat'],
                ['medium', 'Sedang'],
                ['low', 'Ringan'],
              ]}
            />
          </Bar>
          <Table
            key={`${state}${severity}${examId}`}
            label="Sesi yang ditandai"
            rows={rows}
            id={(i) => i.id}
            onOpen={(i) => open(<Review item={i} onDone={refresh} />, 'sdg')}
            empty={<Nothing title={query || examId || severity !== 'all' ? 'Tidak ada sesi yang cocok' : state === 'pending' ? 'Semua sesi sudah ditinjau' : 'Belum ada di sini'} />}
            columns={[
              { key: 'nama', label: 'Peserta', wide: true, sort: (i) => i.studentName, cell: (i) => <Two sub={i.examTitle}>{i.studentName}</Two> },
              { key: 'apa', label: 'Yang tercatat', cell: (i) => i.flags.map(flagWords).join('; ') },
              { key: 'bobot', label: 'Bobot', sort: (i) => ['low', 'medium', 'high'].indexOf(i.severity), cell: (i) => <State tone={WEIGHT[i.severity][1]}>{WEIGHT[i.severity][0]}</State> },
              { key: 'putusan', label: 'Keputusan', extra: true, cell: (i) => <State tone={VERDICT[reviewState(i.review)][1]}>{VERDICT[reviewState(i.review)][0]}</State> },
              { key: 'selesai', label: 'Selesai', align: 'right', extra: true, sort: (i) => i.completedAtMs, cell: (i) => (i.completedAtMs ? dayClock(i.completedAtMs) : 'Masih berjalan') },
            ]}
          />
        </>
      )}
    </Page>
  );
};
