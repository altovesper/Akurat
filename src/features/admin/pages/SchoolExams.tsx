'use client';

import { FC, Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { DotRows } from '../charts';
import { count, day, dayClock, decimal, millis } from '../format';
import { Bar, Choice, Field, FormSheet, has, IconButton, Loading, Nothing, Page, Part, State, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';
import { SCHOOL_SIDE } from './Classes';

type Status = 'draft' | 'active' | 'closed';
interface Exam {
  id: string;
  title: string;
  className: string;
  teacherName: string;
  durationMinutes: number;
  status: Status;
  examType: string;
  createdAt: string | null;
}
interface Session {
  id: string;
  studentName: string;
  scheduleId: string | null;
  status: string;
  numericScore: number | null;
  comprehensionSummary: Record<string, number>;
  anomalyFlags: unknown[];
  startedAt: string | null;
  completedAt: string | null;
}
interface SchoolSide {
  schedules: Exam[];
  sessions: Session[];
  stats: { comprehensionDistribution: Record<string, number>; domainPerformance: Record<string, { count: number; comprehensionCounts: Record<string, number> }> };
}
const EXAM: Record<Status, [string, 'ok' | 'wait' | 'off']> = { active: ['Dibuka', 'ok'], draft: ['Draf', 'wait'], closed: ['Ditutup', 'off'] };
const SESSION: Record<string, [string, 'ok' | 'wait' | 'bad' | 'off']> = { in_progress: ['Mengerjakan', 'wait'], completed: ['Selesai', 'ok'], terminated: ['Dihentikan', 'bad'], abandoned: ['Ditinggalkan', 'off'] };
const GRASP: Record<string, string> = { paham_konsep: 'Paham konsep', paham_sebagian: 'Paham sebagian', tidak_paham: 'Belum paham', miskonsepsi: 'Salah konsep', hasil_nebak: 'Menebak' };

const ExamForm: FC<{ exam: Exam; onDone: () => void }> = ({ exam, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [title, setTitle] = useState(exam.title);
  const [minutes, setMinutes] = useState(String(exam.durationMinutes));
  const [status, setStatus] = useState(exam.status);
  return (
    <FormSheet
      title="Ubah ujian"
      save="Simpan perubahan"
      disabled={!title.trim() || !(Number(minutes) > 0)}
      onSave={async () => {
        await call(SCHOOL_SIDE, { method: 'PATCH', body: { collection: 'exam_schedules', id: exam.id, data: { title: title.trim(), durationMinutes: Number(minutes), status } } });
        toast('Ujian diperbarui');
        onDone();
      }}
    >
      <p className="p">
        {exam.className}, {exam.teacherName}
      </p>
      <Field label="Judul">{(id) => <input id={id} type="text" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field half label="Waktu pengerjaan, menit">
        {(id) => <input id={id} type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />}
      </Field>
      <Field half label="Status" hint={status === 'active' && exam.status !== 'active' ? 'Siswa langsung bisa masuk dengan kodenya.' : status === 'closed' && exam.status === 'active' ? 'Siswa baru tidak bisa masuk lagi.' : undefined}>
        {(id) => (
          <select id={id} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            <option value="draft">Draf</option>
            <option value="active">Dibuka</option>
            <option value="closed">Ditutup</option>
          </select>
        )}
      </Field>
    </FormSheet>
  );
};

export const SchoolExams: FC = () => {
  const { data, error, mutate } = useAuthSWR<SchoolSide>(SCHOOL_SIDE, { refreshInterval: 30_000 });
  const params = useSearchParams();
  const { open, close } = useSheet();
  const { call, act } = useAdmin();
  const ask = useAsk();
  const [view, setView] = useState<'exams' | 'sessions'>(params.get('view') === 'sessions' ? 'sessions' : 'exams');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const refresh = () => void mutate();
  const { schedules, sessions } = data ?? { schedules: [], sessions: [] };
  const titles = useMemo(() => new Map(data?.schedules.map((e) => [e.id, e])), [data]);
  const of = (e: Exam) => sessions.filter((s) => s.scheduleId === e.id);
  const mean = (list: Session[]) => {
    const scores = list.flatMap((s) => (s.numericScore === null ? [] : [s.numericScore]));
    return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  };
  const remove = async (collection: string, id: string, title: string, body: string) => {
    if (!(await ask({ title, body, yes: 'Hapus', danger: true }))) return;
    if (await act(() => call(`${SCHOOL_SIDE}?collection=${collection}&id=${id}`, { method: 'DELETE' }), 'Sudah dihapus')) {
      close();
      refresh();
    }
  };
  const Attempt: FC<{ s: Session }> = ({ s }) => {
    const exam = titles.get(s.scheduleId ?? '');
    const grasp = Object.entries(s.comprehensionSummary).filter(([, n]) => n > 0);
    return (
      <SheetFrame title={s.studentName}>
        <dl className="a-facts">
          <dt>Ujian</dt>
          <dd>{exam ? `${exam.title}, ${exam.className}` : 'Ujiannya sudah dihapus'}</dd>
          <dt>Nilai</dt>
          <dd>{s.numericScore === null ? 'Belum ada' : decimal(s.numericScore)}</dd>
          <dt>Mulai</dt>
          <dd>{dayClock(s.startedAt)}</dd>
          <dt>Selesai</dt>
          <dd>{s.completedAt ? dayClock(s.completedAt) : 'Belum'}</dd>
          {grasp.map(([k, n]) => (
            <Fragment key={k}>
              <dt>{GRASP[k] ?? k}</dt>
              <dd>{count(n)} kompetensi</dd>
            </Fragment>
          ))}
          <dt>Kejadian tidak biasa</dt>
          <dd>{s.anomalyFlags.length ? `${s.anomalyFlags.length} tercatat` : 'Tidak ada'}</dd>
        </dl>
        <div className="a-gaptop">
          <TextButton danger onClick={() => void remove('exam_sessions', s.id, `Hapus pengerjaan ${s.studentName}?`, 'Jawaban dan nilainya hilang selamanya, dan siswa ini bisa mengerjakan ujiannya lagi.')}>
            Hapus pengerjaan ini
          </TextButton>
        </div>
      </SheetFrame>
    );
  };
  const exams = schedules.filter((e) => (status === 'all' || e.status === status) && has(query, e.title, e.className, e.teacherName));
  const tries = sessions.filter((s) => (status === 'all' || s.status === status) && has(query, s.studentName, titles.get(s.scheduleId ?? '')?.title));
  const domains = Object.entries(data?.stats.domainPerformance ?? {});
  const grasp = Object.entries(data?.stats.comprehensionDistribution ?? {}).filter(([, n]) => n > 0);
  const pick = (v: typeof view) => {
    setView(v);
    setStatus('all');
    setQuery('');
  };
  return (
    <Page
      title="Ujian sekolah"
      about="Ujian yang dibuat guru untuk kelasnya. Nilai, sebaran, dan mutu soalnya ada di halaman Statistik."
      facts={
        data && [
          { label: 'Ujian', value: count(schedules.length), note: `${count(schedules.filter((e) => e.status === 'active').length)} sedang dibuka` },
          { label: 'Pengerjaan', value: count(sessions.length) },
          { label: 'Selesai', value: count(sessions.filter((s) => s.status === 'completed').length), note: 'sudah dinilai' },
        ]
      }
      actions={
        <Link className="btn l kc1" href="/admin/analytics">
          Buka statistik
        </Link>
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
            <SearchBox value={query} onChange={setQuery} label={view === 'exams' ? 'Cari ujian, kelas, atau guru' : 'Cari siswa atau ujian'} />
            <Choice
              label="Yang dilihat"
              value={view}
              onChange={(v) => pick(v)}
              options={[
                ['exams', 'Ujian', schedules.length],
                ['sessions', 'Pengerjaan siswa', sessions.length],
              ]}
            />
            <label className="a-pick">
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">Semua</option>
                {Object.entries(view === 'exams' ? EXAM : SESSION).map(([k, [name]]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </Bar>
          {view === 'exams' ? (
            <Table
              key={`u${status}`}
              label="Daftar ujian sekolah"
              rows={exams}
              id={(e) => e.id}
              onOpen={(e) => open(<ExamForm exam={e} onDone={refresh} />, 'sdg')}
              empty={<Nothing title={query ? 'Tidak ada ujian yang cocok' : 'Belum ada ujian di sini'} />}
              columns={[
                { key: 'judul', label: 'Ujian', wide: true, sort: (e) => e.title, cell: (e) => <Two sub={`${e.className}, ${e.teacherName}`}>{e.title}</Two> },
                { key: 'status', label: 'Status', sort: (e) => e.status, cell: (e) => <State tone={EXAM[e.status]?.[1]}>{EXAM[e.status]?.[0] ?? e.status}</State> },
                { key: 'cara', label: 'Bentuk', extra: true, cell: (e) => (e.examType === 'tp' ? 'Menyesuaikan jawaban' : 'Soal tetap') },
                { key: 'waktu', label: 'Waktu', align: 'right', extra: true, sort: (e) => e.durationMinutes, cell: (e) => `${count(e.durationMinutes)} mnt` },
                { key: 'siswa', label: 'Dikerjakan', align: 'right', sort: (e) => of(e).length, cell: (e) => count(of(e).length) },
                { key: 'rata', label: 'Rata-rata', align: 'right', sort: (e) => mean(of(e)), cell: (e) => (mean(of(e)) === null ? 'Belum ada' : decimal(mean(of(e))!)) },
                { key: 'dibuat', label: 'Dibuat', align: 'right', extra: true, sort: (e) => millis(e.createdAt), cell: (e) => day(e.createdAt) },
              ]}
              actions={(e) => (
                <IconButton
                  icon="trash"
                  danger
                  label={`Hapus ${e.title}`}
                  onClick={() => void remove('exam_schedules', e.id, `Hapus ${e.title}?`, 'Ujian yang sudah punya hasil siswa tidak bisa dihapus. Tutup saja ujiannya, atau hapus dulu pengerjaannya.')}
                />
              )}
            />
          ) : (
            <Table
              key={`p${status}`}
              label="Daftar pengerjaan siswa"
              rows={tries}
              id={(s) => s.id}
              onOpen={(s) => open(<Attempt s={s} />, 'sdg')}
              empty={<Nothing title={query ? 'Tidak ada pengerjaan yang cocok' : 'Belum ada pengerjaan di sini'} />}
              columns={[
                { key: 'siswa', label: 'Siswa', wide: true, sort: (s) => s.studentName, cell: (s) => <Two sub={titles.get(s.scheduleId ?? '')?.title}>{s.studentName}</Two> },
                { key: 'status', label: 'Status', sort: (s) => s.status, cell: (s) => <State tone={SESSION[s.status]?.[1]}>{SESSION[s.status]?.[0] ?? s.status}</State> },
                { key: 'nilai', label: 'Nilai', align: 'right', sort: (s) => s.numericScore, cell: (s) => (s.numericScore === null ? 'Belum ada' : decimal(s.numericScore)) },
                { key: 'catatan', label: 'Kejadian', align: 'right', extra: true, sort: (s) => s.anomalyFlags.length, cell: (s) => (s.anomalyFlags.length ? count(s.anomalyFlags.length) : 'Tidak ada') },
                { key: 'mulai', label: 'Mulai', align: 'right', sort: (s) => millis(s.startedAt), cell: (s) => dayClock(s.startedAt) },
              ]}
            />
          )}
          {view === 'sessions' && sessions.length >= 200 && <p className="p">Yang tampil 200 pengerjaan terbaru. Statistik menghitung semuanya.</p>}
          {grasp.length > 0 && (
            <Part title="Pemahaman siswa" about="Dari ujian yang menanyakan alasan jawabannya, dihitung per kompetensi.">
              <DotRows items={grasp.map(([k, n]) => ({ label: GRASP[k] ?? k, value: n, color: 'var(--sekolah)' }))} total={grasp.reduce((n, [, x]) => n + x, 0)} unit="jawaban" />
              {domains.length > 0 && (
                <Table
                  label="Pemahaman per kompetensi"
                  rows={domains}
                  id={([k]) => k}
                  size={5}
                  empty={null}
                  columns={[
                    { key: 'nama', label: 'Kompetensi', wide: true, cell: ([k]) => k.toUpperCase() },
                    { key: 'n', label: 'Dikerjakan', align: 'right', sort: ([, d]) => d.count, cell: ([, d]) => count(d.count) },
                    ...Object.entries(GRASP).map(([g, name]) => ({ key: g, label: name, align: 'right' as const, extra: g !== 'paham_konsep', cell: ([, d]: (typeof domains)[number]) => count(d.comprehensionCounts[g] ?? 0) })),
                  ]}
                />
              )}
            </Part>
          )}
        </>
      )}
    </Page>
  );
};
