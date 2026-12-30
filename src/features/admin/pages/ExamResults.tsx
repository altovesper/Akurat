'use client';

import { FC, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ExamResult, Office, Results } from '@/server/exam-office';
import { DOMAIN_NAME, DOMAINS, GRADES, nodeAt, NODES, PASS, PATH, type PathNode } from '@/lib/exam-path';
import { summarize } from '@/lib/item-statistics';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { Icon } from '@/features/classroom/ui/icons';
import { SearchBox } from '@/features/classroom/ui/kit';
import { DownloadSheet } from '../Download';
import { ExamPicker } from '../ExamPicker';
import { PathMap, TwelveDots } from '../ExamPath';
import { count, day, dayClock, decimal } from '../format';
import { Bar, Choice, Figures, has, Loading, Nothing, Page, Part, State, Table, TextButton, Trouble, Two } from '../ui';
import { flagWords, OFFICE, useAttempt } from './ExamLive';

const LEVEL: Record<string, string> = { rendah: 'Rendah', medium: 'Sedang', tinggi: 'Tinggi' };
const routeWords = (path: string[]) => path.map((p) => LEVEL[p] ?? p).join(', ');
export const CERT: Record<string, [string, 'ok' | 'wait' | 'bad' | 'off']> = { pending: ['Menunggu persetujuan', 'wait'], approved: ['Disetujui', 'ok'], sent: ['Dikirim', 'ok'], revoked: ['Dicabut', 'bad'] };

/** One finished attempt: the way through, what was right in each stage, and what that says. */
export const ResultSheet: FC<{ r: ExamResult; exam?: string; attempt: ReturnType<typeof useAttempt> }> = ({ r, exam, attempt }) => {
  const { close } = useSheet();
  const last = r.stages.find((s) => s.stageNumber === 3);
  return (
    <SheetFrame
      title={r.name}
      footer={
        <div className="br2">
          {r.releasedAt ? (
            <button type="button" className="btn l" onClick={close}>
              Tutup
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => void attempt.release(r).then((ok) => ok && close())}>
              Buka hasil untuk peserta
            </button>
          )}
          <TextButton danger onClick={() => void attempt.cancel(r)}>
            Batalkan pengerjaan
          </TextButton>
        </div>
      }
    >
      <Figures
        items={[
          { label: 'Nilai', value: r.score === null ? 'Belum ada' : decimal(r.score) },
          { label: 'Predikat', value: r.grade ?? 'Belum ada' },
        ]}
      />
      <ol className="x-stages">
        {r.stages.map((s) => (
          <li key={s.stageNumber}>
            <div>
              <b>
                Tahap {s.stageNumber}, {(LEVEL[s.stageDifficulty] ?? s.stageDifficulty).toLowerCase()}
              </b>
              <small>
                {s.totalCorrect} dari 12 benar, {s.passed ? 'lulus' : 'belum lulus'}
              </small>
            </div>
            <TwelveDots filled={{ knowing: s.knowingCorrect, applying: s.applyingCorrect, reasoning: s.reasoningCorrect }} />
          </li>
        ))}
      </ol>
      <p className="x-key">
        {DOMAINS.map((d) => (
          <span key={d} className={d}>
            {DOMAIN_NAME[d]}
          </span>
        ))}
      </p>
      {last && r.grade && (
        <p className="p">
          Predikat ditentukan jalurnya: tahap 3 {PATH[nodeAt(3, r.path)].name.toLowerCase()} dan {last.passed ? 'lulus' : 'belum lulus'} berarti {r.grade}. Lulus butuh {PASS} jawaban benar.
        </p>
      )}
      {r.conclusions && (
        <dl className="x-says">
          {DOMAINS.map((d) => (
            <div key={d}>
              <dt>
                {DOMAIN_NAME[d]} <span>{decimal(r.conclusions![d].score, 0)}%</span>
              </dt>
              <dd>{r.conclusions![d].description}</dd>
            </div>
          ))}
        </dl>
      )}
      <dl className="a-facts">
        {exam && (
          <>
            <dt>Ujian</dt>
            <dd>{exam}</dd>
          </>
        )}
        <dt>Selesai</dt>
        <dd>{dayClock(r.completedAt)}</dd>
        <dt>Hasil</dt>
        <dd>{r.releasedAt ? `Dibuka ${dayClock(r.releasedAt)}` : 'Belum dibuka'}</dd>
        <dt>Sertifikat</dt>
        <dd>{r.certificate ? (CERT[r.certificate]?.[0] ?? r.certificate) : 'Belum dibuat'}</dd>
        {r.flags.length > 0 && (
          <>
            <dt>Kejadian</dt>
            <dd>{r.flags.map(flagWords).join(', ')}</dd>
          </>
        )}
      </dl>
    </SheetFrame>
  );
};

export const ResultTable: FC<{ results: ExamResult[]; titles?: Map<string, string>; attempt: ReturnType<typeof useAttempt>; empty?: string }> = ({ results, titles, attempt, empty }) => {
  const { open } = useSheet();
  return (
    <Table
      label="Hasil peserta"
      rows={results}
      id={(r) => r.id}
      first={{ key: 'selesai', down: true }}
      onOpen={(r) => open(<ResultSheet r={r} exam={titles?.get(r.examId)} attempt={attempt} />, 'lbr2')}
      empty={<Nothing title={empty ?? 'Belum ada hasil'} />}
      columns={[
        { key: 'nama', label: 'Peserta', wide: true, sort: (r) => r.name, cell: (r) => <Two sub={titles?.get(r.examId) ?? `Jalur ${routeWords(r.path).toLowerCase()}`}>{r.name}</Two> },
        {
          key: 'benar',
          label: 'Benar tiap tahap',
          extra: true,
          cell: (r) => (
            <span className="x-three">
              {r.stages.map((s) => (
                <span key={s.stageNumber} className={s.passed ? 'up' : ''}>
                  {s.totalCorrect}
                </span>
              ))}
            </span>
          ),
        },
        { key: 'nilai', label: 'Nilai', align: 'right', sort: (r) => r.score, cell: (r) => (r.score === null ? 'Belum ada' : decimal(r.score)) },
        { key: 'predikat', label: 'Predikat', sort: (r) => GRADES.indexOf(r.grade as (typeof GRADES)[number]), cell: (r) => (r.grade ? <span className={`x-grade g-${r.grade.toLowerCase()}`}>{r.grade}</span> : 'Belum ada') },
        { key: 'selesai', label: 'Selesai', align: 'right', extra: true, sort: (r) => r.completedAt, cell: (r) => day(r.completedAt) },
        { key: 'hasil', label: 'Hasil', sort: (r) => (r.releasedAt ? 1 : 0), cell: (r) => (r.releasedAt ? <State tone="off">Dibuka</State> : <State tone="wait">Belum dibuka</State>) },
      ]}
      actions={(r) => (r.releasedAt ? null : <TextButton onClick={() => void attempt.release(r)}>Buka</TextButton>)}
    />
  );
};

export const ExamResults: FC = () => {
  const params = useSearchParams();
  const { data, error, mutate } = useAuthSWR<Results>(`${OFFICE}?results=1`, { refreshInterval: 30_000 });
  const office = useAuthSWR<Office>(OFFICE, { refreshInterval: 0 });
  const [examId, setExamId] = useState(params.get('ujian') ?? 'all');
  const [view, setView] = useState<'all' | 'held'>('all');
  const [node, setNode] = useState<PathNode | null>(null);
  const [query, setQuery] = useState('');
  const { open } = useSheet();
  const attempt = useAttempt(() => void mutate());
  const titles = useMemo(() => new Map(data?.exams.map((e) => [e.id, e.title])), [data]);
  const mine = useMemo(() => (data?.results ?? []).filter((r) => examId === 'all' || r.examId === examId), [data, examId]);
  if (!data) return <Page title="Hasil ujian">{error ? <Trouble onRetry={() => void mutate()} /> : <Loading />}</Page>;
  const held = mine.filter((r) => !r.releasedAt);
  const through = (n: PathNode) => mine.filter((r) => r.path.length >= PATH[n].stage && nodeAt(PATH[n].stage, r.path) === n);
  const passed = (n: PathNode) => through(n).filter((r) => r.stages.find((s) => s.stageNumber === PATH[n].stage)?.passed).length;
  const list = (view === 'held' ? held : mine).filter((r) => (!node || through(node).includes(r)) && has(query, r.name, r.grade, titles.get(r.examId)));
  const s = summarize(mine.flatMap((r) => (r.score === null ? [] : [r.score])));
  const most = Math.max(1, ...NODES.map((n) => through(n).length));
  const used = (office.data?.exams ?? []).filter((e) => e.done > 0);
  const exam = data.exams.find((e) => e.id === examId);
  const table = (rows: ExamResult[]) => [
    ['Nama', 'Ujian', 'Nilai', 'Predikat', 'Jalur', 'Benar tahap 1', 'Benar tahap 2', 'Benar tahap 3', 'Knowing (%)', 'Applying (%)', 'Reasoning (%)', 'Selesai', 'Hasil dibuka'],
    ...rows.map((r) => [
      r.name,
      titles.get(r.examId),
      r.score,
      r.grade,
      routeWords(r.path),
      ...[1, 2, 3].map((n) => r.stages.find((x) => x.stageNumber === n)?.totalCorrect),
      ...DOMAINS.map((d) => r.conclusions?.[d].score),
      dayClock(r.completedAt),
      r.releasedAt ? 'Ya' : 'Belum',
    ]),
  ];
  const save = () =>
    open(
      <DownloadSheet
        name={['Hasil AKURAT Exam', exam?.title ?? 'Semua ujian']}
        about={`${count(mine.length)} peserta selesai${s ? `, rata-rata ${decimal(s.mean)}, median ${decimal(s.median)}` : ''}.`}
        rows={() => table(mine)}
        n={mine.length}
        part={{ label: 'Yang tampil sekarang', n: list.length, rows: () => table(list) }}
      />,
      'sdg'
    );
  return (
    <Page
      title="Hasil ujian"
      about="Jalur yang dilalui peserta, predikatnya, dan hasil mana yang belum dibuka. Sebaran nilai dan mutu soal ada di Statistik."
      actions={
        mine.length > 0 && (
          <>
            <button type="button" className="btn l" onClick={save}>
              <Icon name="download" />
              Unduh hasil
            </button>
            {exam && held.length > 0 && (
              <button type="button" className="btn" onClick={() => void attempt.releaseAll(exam.id, exam.title, held.length)}>
                Buka {count(held.length)} hasil
              </button>
            )}
          </>
        )
      }
      facts={[
        { label: 'Selesai', value: count(mine.length), note: exam?.title ?? 'semua ujian' },
        { label: 'Rata-rata', value: s ? decimal(s.mean) : 'Belum ada', note: s ? `Median ${decimal(s.median)}` : undefined },
        { label: 'Rentang nilai', value: s ? `${decimal(s.min, 0)} sampai ${decimal(s.max, 0)}` : 'Belum ada' },
        { label: 'Belum dibuka', value: count(held.length), tone: held.length ? 'warn' : undefined, note: held.length ? 'peserta belum melihat nilainya' : 'semua sudah dibuka' },
      ]}
    >
      {!data.results.length ? (
        <Nothing title="Belum ada hasil">Nilai dan analisisnya muncul setelah peserta menyelesaikan tahap ketiga.</Nothing>
      ) : (
        <>
          {office.data && (
            <ExamPicker
              title="Ujian yang dilihat"
              results
              exams={used}
              now={office.data?.now ?? 0}
              value={examId}
              onChange={(v) => (setExamId(v), setNode(null))}
              all={{ note: `${count(data.results.length)} hasil dari ${count(used.length)} ujian` }}
            />
          )}
          <Part title="Jalur yang dilalui" about="Berapa orang yang sampai di tiap jalur, dan berapa yang lulus di sana. Tekan satu jalur untuk melihat orangnya.">
            <PathMap
              picked={node}
              onPick={(n) => setNode(node === n ? null : n)}
              end={(n) => `${count(through(n).length)} orang`}
              cell={(n) => {
                const all = through(n).length;
                const ok = passed(n);
                return (
                  <>
                    <span className="x-meter" style={{ width: `${Math.max(all ? 4 : 0, (all / most) * 100)}%` }}>
                      <i style={{ flexGrow: ok }} />
                      <u style={{ flexGrow: all - ok }} />
                    </span>
                    <small className="x-pass">{all ? `${count(ok)} lulus${PATH[n].grades ? ` (${PATH[n].grades![0]})` : ''}, ${count(all - ok)} belum${PATH[n].grades ? ` (${PATH[n].grades![1]})` : ''}` : 'Belum ada yang lewat sini'}</small>
                  </>
                );
              }}
            />
          </Part>
          <Part title="Predikat" about="Predikat mengikuti jalur di tahap 3 dan lulus tidaknya di sana.">
            <div className="x-grades">
              {GRADES.map((g) => {
                const k = mine.filter((r) => r.grade === g).length;
                return (
                  <button key={g} type="button" className={`g-${g.toLowerCase()}`} aria-pressed={query === g} disabled={!k} onClick={() => setQuery(query === g ? '' : g)}>
                    <span>{g}</span>
                    <b>{count(k)}</b>
                    <small>{decimal((k / Math.max(1, mine.length)) * 100, 0)}% peserta</small>
                    <i style={{ height: `${(k / Math.max(1, ...GRADES.map((x) => mine.filter((r) => r.grade === x).length))) * 100}%` }} />
                  </button>
                );
              })}
            </div>
          </Part>
          <Part title="Peserta" about={node ? `Hanya yang melewati tahap ${PATH[node].stage}, ${PATH[node].name.toLowerCase()}.` : undefined} end={node ? <TextButton onClick={() => setNode(null)}>Tampilkan semua</TextButton> : undefined}>
            <Bar>
              <SearchBox value={query} onChange={setQuery} label="Cari nama atau predikat" />
              <Choice
                label="Hasil"
                value={view}
                onChange={(v) => setView(v)}
                options={[
                  ['all', 'Semua', mine.length],
                  ['held', 'Belum dibuka', held.length],
                ]}
              />
            </Bar>
            <ResultTable
              key={`${view}${node}${examId}`}
              results={list}
              titles={examId === 'all' ? titles : undefined}
              attempt={attempt}
              empty={query ? 'Tidak ada peserta yang cocok' : view === 'held' ? 'Semua hasil sudah dibuka' : 'Belum ada hasil'}
            />
          </Part>
          <p className="p">
            Rata-rata bisa menipu di ujian bertahap, karena tiap jalur memakai soal yang berbeda.{' '}
            <Link className="lk" href="/admin/analytics/exam">
              Buka statistik lengkap
            </Link>
          </p>
        </>
      )}
    </Page>
  );
};
