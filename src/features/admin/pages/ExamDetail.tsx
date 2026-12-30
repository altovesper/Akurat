'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ExamResult, LivePerson, Office, OfficeExam, Results } from '@/server/exam-office';
import { validateExamWindow } from '@/lib/exam-schedule-validation';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { Icon } from '@/features/classroom/ui/icons';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { useCopy } from '@/features/classroom/ui/kit';
import { useAsk } from '../Confirm';
import { examState } from '../exam-state';
import { LiveMap } from '../ExamPath';
import { count, dayClock, decimal, localInput } from '../format';
import { Field, FormSheet, Loading, Nothing, Page, Part, State, TextButton, Trouble, useTick } from '../ui';
import { useAdmin } from '../useAdmin';
import { OFFICE, PeopleTable, PersonSheet, useAttempt } from './ExamLive';
import { ResultTable } from './ExamResults';

const Schedule: FC<{ exam: OfficeExam; onDone: () => void }> = ({ exam, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [opens, setOpens] = useState(localInput(exam.opens));
  const [closes, setCloses] = useState(localInput(exam.closes));
  const ms = (v: string) => (v ? new Date(v).getTime() : null);
  const wrong = validateExamWindow(ms(opens), ms(closes));
  return (
    <FormSheet
      title="Ubah jadwal"
      save="Simpan jadwal"
      disabled={!!wrong}
      onSave={async () => {
        await call(`/api/admin/msat/${exam.id}`, { method: 'PATCH', body: { action: 'update_schedule', scheduledAt: opens ? new Date(opens).toISOString() : null, closesAt: closes ? new Date(closes).toISOString() : null } });
        toast('Jadwal disimpan');
        onDone();
      }}
    >
      <Field half label="Dibuka" hint="Kosongkan kalau boleh masuk kapan saja.">
        {(id) => <input id={id} type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} />}
      </Field>
      <Field half label="Ditutup" hint={wrong ? <span className="no">{wrong}</span> : 'Setelah ini peserta baru tidak bisa masuk. Yang sedang mengerjakan tetap lanjut sampai waktunya habis, lalu semuanya diselesaikan otomatis.'}>
        {(id) => <input id={id} type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />}
      </Field>
    </FormSheet>
  );
};

export const ExamDetail: FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const { data, error, mutate } = useAuthSWR<Office>(OFFICE, { refreshInterval: 5_000 });
  const done = useAuthSWR<Results>(`${OFFICE}?results=1&exam=${examId}`, { refreshInterval: 20_000 });
  const now = useTick();
  const { open } = useSheet();
  const copy = useCopy();
  const ask = useAsk();
  const refresh = () => (void mutate(), void done.mutate());
  const attempt = useAttempt(refresh);
  const back = { href: '/admin/msat', label: 'Pantauan langsung' };
  if (!data)
    return (
      <Page back={back} title="Ujian">
        {error ? <Trouble onRetry={refresh} /> : <Loading />}
      </Page>
    );
  const exam = data.exams.find((e) => e.id === examId);
  if (!exam)
    return (
      <Page back={back} title="Ujian tidak ditemukan">
        <Nothing
          title="Mungkin ujiannya sudah dihapus"
          action={
            <Link className="btn l kc1" href="/admin/msat">
              Lihat semua ujian
            </Link>
          }
        />
      </Page>
    );
  const people = data.people.filter((p) => p.examId === examId);
  const [state, tone] = examState(exam, now || data.now);
  const show = (p: LivePerson) => open(<PersonSheet person={p} exam={exam} onDone={refresh} />, 'sdg');
  const results: ExamResult[] = done.data?.results ?? [];
  const closed = exam.status !== 'active' && exam.status !== 'in_progress';
  const start = async () => {
    if (await ask({ title: `Mulai ujian untuk ${count(exam.waiting)} peserta?`, body: 'Semua yang ada di ruang tunggu langsung masuk ke tahap 1 dan waktunya berjalan.', yes: 'Mulai ujian' }))
      await attempt.run(exam.id, { action: 'start' }, 'Ujian dimulai');
  };
  const skipAll = async () => {
    if (await ask({ title: `Akhiri istirahat ${count(exam.resting)} peserta?`, body: 'Mereka bisa langsung melanjutkan ke tahap berikutnya.', yes: 'Akhiri istirahat' })) await attempt.run(exam.id, { action: 'skip_break_all' }, 'Istirahat diakhiri');
  };
  const toggle = async () => {
    const yes = closed
      ? await ask({ title: 'Buka ujian ini lagi?', body: 'Siapa pun yang punya kodenya bisa masuk selama jadwalnya masih berlaku.', yes: 'Buka ujian' })
      : await ask({ title: 'Tutup ujian ini?', body: 'Kodenya berhenti berlaku untuk peserta baru. Yang sudah di dalam tetap bisa menyelesaikan, dan kamu bisa membukanya lagi kapan saja.', yes: 'Tutup ujian' });
    if (yes) await attempt.run(exam.id, { action: closed ? 'activate' : 'deactivate' }, closed ? 'Ujian dibuka' : 'Ujian ditutup');
  };
  const waiting = [
    exam.waiting > 0 && { key: 'start', title: `${count(exam.waiting)} peserta di ruang tunggu`, about: 'Mereka masuk bersamaan begitu ujian dimulai.', label: 'Mulai ujian', main: true, run: start },
    exam.held > 0 && { key: 'held', title: `${count(exam.held)} hasil belum dibuka`, about: 'Peserta sudah selesai tetapi belum melihat nilainya.', label: 'Buka semua hasil', run: () => attempt.releaseAll(exam.id, exam.title, exam.held) },
    exam.resting > 0 && { key: 'rest', title: `${count(exam.resting)} peserta istirahat`, about: 'Lanjut sendiri setelah waktunya habis.', label: 'Akhiri istirahat', run: skipAll },
  ].filter((x) => !!x);
  return (
    <Page
      back={back}
      title={exam.title}
      about={
        <>
          <State tone={tone}>{state}</State>. {exam.waitingRoom ? 'Peserta menunggu sampai kamu memulai.' : 'Peserta langsung mengerjakan setelah memasukkan kode.'}
        </>
      }
      actions={
        <button type="button" className="btn l" onClick={() => void toggle()}>
          {closed ? 'Buka ujian' : 'Tutup ujian'}
        </button>
      }
      facts={[
        { label: 'Peserta', value: count(exam.joined) },
        { label: 'Sedang di dalam', value: count(exam.waiting + exam.working + exam.resting) },
        { label: 'Selesai', value: count(exam.done), note: exam.held ? `${count(exam.held)} hasil belum dibuka` : undefined },
        { label: 'Rata-rata', value: exam.mean === null ? 'Belum ada' : decimal(exam.mean), note: exam.mean === null ? undefined : 'dari 100' },
      ]}
    >
      <section className="a-part x-watch">
        <div className="x-ticket">
          <div>
            <dl className="x-when">
              <div>
                <dt>Dibuka</dt>
                <dd>{exam.opens ? `${dayClock(exam.opens)} WIB` : 'Kapan saja'}</dd>
              </div>
              <div>
                <dt>{exam.closes || exam.byItself || exam.status === 'inactive' ? 'Ditutup' : 'Ditutup otomatis'}</dt>
                <dd>{exam.byItself ? 'Otomatis' : exam.closes ? `${dayClock(exam.closes)} WIB` : exam.shuts && exam.status !== 'inactive' ? `${dayClock(exam.shuts)} WIB` : 'Sudah ditutup'}</dd>
              </div>
              <div>
                <dt>Waktu tiap tahap</dt>
                <dd>{exam.minutes} menit</dd>
              </div>
              <div>
                <dt>Istirahat</dt>
                <dd>{exam.rest} menit</dd>
              </div>
            </dl>
            <div className="a-acts">
              <TextButton onClick={() => open(<Schedule exam={exam} onDone={refresh} />, 'sdg')}>Ubah jadwal</TextButton>
              <Link className="a-txt" href={`/admin/analytics/exam?ujian=${exam.id}`}>
                Statistik
              </Link>
              {exam.flagged > 0 && (
                <Link className="a-txt" href={`/admin/msat/anomalies?ujian=${exam.id}`}>
                  {count(exam.flagged)} sesi perlu ditinjau
                </Link>
              )}
            </div>
          </div>
          <div className="x-pass0">
            <small>Kode masuk</small>
            <b>{exam.code}</b>
            <span>
              <button type="button" onClick={() => copy(exam.code, `Kode ${exam.code} disalin`)}>
                <Icon name="copy" />
                Salin kode
              </button>
              <button type="button" onClick={() => copy(`${window.location.origin}/exam?kode=${exam.code}`, 'Tautan disalin')}>
                <Icon name="link" />
                Salin tautan
              </button>
            </span>
          </div>
        </div>
        {waiting.length > 0 && (
          <ul className="x-now">
            {waiting.map((w) => (
              <li key={w.key}>
                <div>
                  <b>{w.title}</b>
                  <small>{w.about}</small>
                </div>
                <button type="button" className={`btn kc1 ${'main' in w && w.main ? '' : 'l'}`} onClick={() => void w.run()}>
                  {w.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Part title="Di mana peserta sekarang" about={people.length ? 'Satu titik adalah satu peserta.' : 'Peserta muncul sebagai titik begitu memasukkan kode.'}>
        <LiveMap people={people} now={now} onOpen={show} gate={exam.waitingRoom} />
      </Part>
      {people.length > 0 && (
        <Part title="Di dalam ujian">
          <PeopleTable people={people} now={now} onOpen={show} attempt={attempt} empty="" />
        </Part>
      )}
      <Part title="Sudah selesai">{results.length ? <ResultTable results={results} attempt={attempt} /> : done.data ? <Nothing title="Belum ada yang selesai">Hasilnya muncul di sini setelah tahap ketiga.</Nothing> : <Loading rows={3} />}</Part>
    </Page>
  );
};
