'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import type { LivePerson, Office, OfficeExam } from '@/server/exam-office';
import { nodeName, NODES, PATH, DOMAINS, NEEDED, type PathNode } from '@/lib/exam-path';
import { describeFlag } from '@/lib/anomaly';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { Icon } from '@/features/classroom/ui/icons';
import { useCopy } from '@/features/classroom/ui/kit';
import { useAsk } from '../Confirm';
import { examState } from '../exam-state';
import { byUrgency, ExamPicker } from '../ExamPicker';
import { LiveMap, standing, timeLeft } from '../ExamPath';
import { clock, count, dayClock } from '../format';
import { IconButton, Loading, Nothing, Page, Part, State, Table, TextButton, Trouble, Two, useTick } from '../ui';
import { useAdmin } from '../useAdmin';

export const OFFICE = '/api/admin/msat/office';
export const flagWords = (flag: string) =>
  describeFlag(flag)
    .label.replace(/\bStage\b/g, 'Tahap')
    .replace(/\bstage\b/g, 'tahap')
    .replace('Skor', 'Nilai');

const ANOTHER = { stop: { label: 'Alasan menghentikan', least: 5, placeholder: 'Misalnya: membuka aplikasi lain saat ujian' }, cancel: { label: 'Alasan membatalkan', least: 5, placeholder: 'Misalnya: peserta salah memilih ujian' } };

/** What an admin can do to one attempt. Every page that lists attempts uses the same words for it. */
export function useAttempt(done: () => void) {
  const { call, act } = useAdmin();
  const ask = useAsk();
  const { close } = useSheet();
  const run = async (examId: string, body: Record<string, unknown>, said: string) => {
    const ok = await act(() => call(`/api/admin/msat/${examId}`, { method: 'PATCH', body }), said);
    if (ok) done();
    return ok;
  };
  return {
    run,
    skipBreak: (p: { id: string; examId: string; name: string }) => run(p.examId, { action: 'skip_break', targetSessionId: p.id }, `${p.name} bisa melanjutkan sekarang`),
    stop: async (p: { id: string; examId: string; name: string }) => {
      const reason = await ask({ title: `Hentikan ujian ${p.name}?`, body: 'Jawaban yang sudah tersimpan langsung dinilai dan ujiannya selesai. Ini tidak bisa dibatalkan.', yes: 'Hentikan ujian', danger: true, reason: ANOTHER.stop });
      if (reason && (await run(p.examId, { action: 'terminate_session', targetSessionId: p.id, reason }, 'Ujian peserta dihentikan'))) close();
    },
    cancel: async (p: { id: string; examId: string; name: string }) => {
      const reason = await ask({
        title: `Batalkan pengerjaan ${p.name}?`,
        body: 'Pengerjaannya dianggap tidak pernah ada: nilai dan sertifikatnya dicabut, tokennya kembali, dan peserta boleh ikut lagi dari awal.',
        yes: 'Batalkan pengerjaan',
        danger: true,
        reason: ANOTHER.cancel,
      });
      if (reason && (await run(p.examId, { action: 'cancel_session', targetSessionId: p.id, reason }, 'Pengerjaan dibatalkan'))) close();
    },
    release: async (p: { id: string; examId: string; name: string }) => {
      if (await ask({ title: `Buka hasil ${p.name}?`, body: 'Peserta langsung bisa melihat nilai dan analisisnya, dan mendapat pemberitahuan. Hasil yang sudah dibuka tidak bisa ditutup lagi.', yes: 'Buka hasil' }))
        return run(p.examId, { action: 'release_result', targetSessionId: p.id }, 'Hasil dibuka');
      return false;
    },
    releaseAll: async (examId: string, title: string, n: number) => {
      if (await ask({ title: `Buka ${count(n)} hasil?`, body: `Semua peserta ${title} yang sudah selesai langsung melihat nilainya dan mendapat pemberitahuan.`, yes: 'Buka semua hasil' }))
        return run(examId, { action: 'release_results_all' }, `${count(n)} hasil dibuka`);
      return false;
    },
  };
}

export const PersonSheet: FC<{ person: LivePerson; exam?: OfficeExam; onDone: () => void }> = ({ person: p, exam, onDone }) => {
  const now = useTick();
  const attempt = useAttempt(onDone);
  const { close } = useSheet();
  return (
    <SheetFrame
      title={p.name}
      footer={
        <div className="br2">
          {p.status === 'on_break' ? (
            <button type="button" className="btn" onClick={() => void attempt.skipBreak(p).then((ok) => ok && close())}>
              Akhiri istirahatnya
            </button>
          ) : (
            <button type="button" className="btn l" onClick={close}>
              Tutup
            </button>
          )}
          {p.status !== 'waiting' && (
            <TextButton danger onClick={() => void attempt.stop(p)}>
              Hentikan
            </TextButton>
          )}
          <TextButton danger onClick={() => void attempt.cancel(p)}>
            Batalkan
          </TextButton>
        </div>
      }
    >
      <dl className="a-facts">
        {exam && (
          <>
            <dt>Ujian</dt>
            <dd>{exam.title}</dd>
          </>
        )}
        <dt>Sekarang</dt>
        <dd>
          {standing(p)}
          {p.status !== 'waiting' && `, ${nodeName(p.node).toLowerCase()}`}
        </dd>
        {p.endsAt && (
          <>
            <dt>{p.status === 'on_break' ? 'Istirahat tersisa' : 'Waktu tersisa'}</dt>
            <dd>{timeLeft(p.endsAt, now)}</dd>
          </>
        )}
        {p.answered !== null && (
          <>
            <dt>Terjawab</dt>
            <dd>{p.answered} dari 12 soal</dd>
          </>
        )}
        {p.scores.map((s, i) => (
          <div key={i} className="contents">
            <dt>Tahap {i + 1}</dt>
            <dd>{s} dari 12 benar</dd>
          </div>
        ))}
        <dt>Mulai</dt>
        <dd>{dayClock(p.joinedAt)}</dd>
        <dt>Pindah tab</dt>
        <dd>{p.violations ? `${p.violations} kali, ujian berhenti sendiri di kali ketiga` : 'Tidak pernah'}</dd>
        {p.flags.length > 0 && (
          <>
            <dt>Kejadian lain</dt>
            <dd>{p.flags.map(flagWords).join(', ')}</dd>
          </>
        )}
      </dl>
    </SheetFrame>
  );
};

/** The people inside, as rows: the same facts as the map, sortable. */
export const PeopleTable: FC<{ people: LivePerson[]; exams?: Map<string, OfficeExam>; now: number; onOpen: (p: LivePerson) => void; attempt: ReturnType<typeof useAttempt>; empty: string }> = ({ people, exams, now, onOpen, attempt, empty }) => (
  <Table
    label="Peserta di dalam ujian"
    rows={people}
    id={(p) => p.id}
    onOpen={onOpen}
    first={{ key: 'sisa' }}
    mark={(p) => (p.flags.length || p.violations ? 'warn' : undefined)}
    empty={<Nothing title={empty} />}
    columns={[
      { key: 'nama', label: 'Peserta', wide: true, sort: (p) => p.name, cell: (p) => <Two sub={exams?.get(p.examId)?.title ?? `Mulai ${clock(p.joinedAt)}`}>{p.name}</Two> },
      { key: 'status', label: 'Sekarang', sort: (p) => p.status, cell: (p) => <State tone={p.status === 'in_progress' ? 'ok' : 'wait'}>{standing(p)}</State> },
      { key: 'tahap', label: 'Tahap', sort: (p) => NODES.indexOf(p.node), cell: (p) => (p.status === 'waiting' ? 'Belum mulai' : `${PATH[p.node].stage}, ${PATH[p.node].name.toLowerCase()}`) },
      { key: 'jawab', label: 'Terjawab', align: 'right', extra: true, sort: (p) => p.answered, cell: (p) => (p.status === 'in_progress' ? `${p.answered ?? 0}/12` : 'Jeda') },
      { key: 'tab', label: 'Pindah tab', align: 'right', extra: true, sort: (p) => p.violations, cell: (p) => (p.violations ? `${p.violations} kali` : 'Tidak') },
      { key: 'sisa', label: 'Sisa waktu', align: 'right', sort: (p) => p.endsAt, cell: (p) => timeLeft(p.endsAt, now) || 'Belum mulai' },
    ]}
    actions={(p) =>
      p.status === 'on_break' ? (
        <IconButton icon="right" label={`Akhiri istirahat ${p.name}`} onClick={() => void attempt.skipBreak(p)} />
      ) : p.status === 'in_progress' ? (
        <IconButton icon="close" danger label={`Hentikan ${p.name}`} onClick={() => void attempt.stop(p)} />
      ) : null
    }
  />
);
export const thinNodes = (stock: Office['stock']) => NODES.filter((n: PathNode) => DOMAINS.some((d) => (stock[n]?.[d] ?? 0) < NEEDED));

export const ExamLive: FC = () => {
  const [on, setOn] = useState(true);
  const { data, error, mutate } = useAuthSWR<Office>(OFFICE, { refreshInterval: on ? 10_000 : 0, revalidateOnFocus: on });
  const now = useTick();
  const { open } = useSheet();
  const copy = useCopy();
  const [chosen, setChosen] = useState('');
  const refresh = () => void mutate();
  const attempt = useAttempt(refresh);
  if (!data) return <Page title="Pantauan langsung">{error ? <Trouble onRetry={refresh} /> : <Loading />}</Page>;
  const at = now || data.now;
  const exam = data.exams.find((e) => e.id === chosen) ?? byUrgency(data.exams, at)[0];
  const people = data.people.filter((p) => p.examId === exam?.id);
  const show = (p: LivePerson) => open(<PersonSheet person={p} exam={exam} onDone={refresh} />, 'sdg');
  const thin = thinNodes(data.stock);
  const inside = (k: LivePerson['status']) => data.people.filter((p) => p.status === k).length;
  const make = (
    <Link className="btn" href="/admin/msat/create">
      Buat ujian
    </Link>
  );
  return (
    <Page
      title="Pantauan langsung"
      about={data.people.length ? 'Pilih ujian yang ingin dipantau. Yang ada pesertanya selalu tampil lebih dulu.' : 'Belum ada peserta di dalam ujian sekarang. Pilih ujian untuk melihat kode dan jadwalnya.'}
      actions={
        <>
          {make}
          <button type="button" className="btn l" aria-pressed={!on} onClick={() => setOn(!on)}>
            {on ? 'Jeda pembaruan' : 'Lanjutkan pembaruan'}
          </button>
        </>
      }
      facts={[
        { label: 'Ruang tunggu', value: count(inside('waiting')) },
        { label: 'Mengerjakan', value: count(inside('in_progress')) },
        { label: 'Istirahat', value: count(inside('on_break')) },
        { label: on ? 'Diperbarui tiap 10 detik' : 'Pembaruan dijeda', value: new Date(data.now).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), note: 'WIB' },
      ]}
    >
      {!exam ? (
        <Nothing title="Belum ada ujian" action={make}>
          Buat ujian pertama, lalu bagikan kodenya ke peserta.
        </Nothing>
      ) : (
        <>
          <ExamPicker title="Ujian yang dipantau" exams={data.exams} now={at} value={exam.id} onChange={setChosen} />
          <section className="a-part x-watch">
            <div className="x-ticket">
              <div>
                <State tone={examState(exam, at)[1]}>{examState(exam, at)[0]}</State>
                <h2>{exam.title}</h2>
                <p>
                  {exam.opens ? `${exam.opens > at ? 'Mulai' : 'Dibuka'} ${dayClock(exam.opens)} WIB` : 'Bisa masuk kapan saja'},{' '}
                  {exam.closes ? `ditutup ${dayClock(exam.closes)} WIB` : exam.shuts && exam.status !== 'inactive' ? `ditutup otomatis ${dayClock(exam.shuts)} WIB` : 'sudah ditutup'}. {exam.minutes} menit tiap tahap.
                </p>
                <div className="a-acts">
                  <Link className="btn kc1" href={`/admin/msat/${exam.id}`}>
                    Kelola ujian
                  </Link>
                  {exam.done > 0 && (
                    <Link className="btn l kc1" href={`/admin/msat/results?ujian=${exam.id}`}>
                      Lihat hasil
                    </Link>
                  )}
                </div>
              </div>
              <div className="x-pass0">
                <small>Kode masuk</small>
                <b>{exam.code}</b>
                <button type="button" onClick={() => copy(exam.code, `Kode ${exam.code} disalin`)}>
                  <Icon name="copy" />
                  Salin
                </button>
              </div>
            </div>
            <dl className="a-figs x-line">
              {(
                [
                  ['Peserta', exam.joined],
                  ['Ruang tunggu', exam.waiting],
                  ['Mengerjakan', exam.working],
                  ['Istirahat', exam.resting],
                  ['Selesai', exam.done],
                ] as const
              ).map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{count(n)}</dd>
                </div>
              ))}
            </dl>
            <div className="a-partbody">
              <LiveMap people={people} now={now} onOpen={show} gate={exam.waitingRoom} />
            </div>
          </section>
          {people.length > 0 && (
            <Part title="Peserta di dalam ujian" about="Baris kuning punya kejadian tidak biasa.">
              <PeopleTable key={exam.id} people={people} now={now} onOpen={show} attempt={attempt} empty="Tidak ada peserta di ujian ini" />
            </Part>
          )}
        </>
      )}
      {thin.length > 0 && (
        <p>
          Soal untuk {thin.map((n) => nodeName(n).toLowerCase()).join('; ')} belum cukup.{' '}
          <Link className="lk" href="/admin/msat/questions">
            Buka bank soal Exam
          </Link>
        </p>
      )}
    </Page>
  );
};
