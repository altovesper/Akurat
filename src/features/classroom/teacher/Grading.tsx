'use client';

import Link from 'next/link';
import { FC, FormEvent, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { byId, lastGrade, percent, plainNumber } from '../lookup';
import { Page } from '../shell/Page';
import { ago, isPast, whenInside } from '../time';
import type { Assignment, Klass, Student, Submission } from '../types';
import { useSheet } from '../ui/Sheet';
import { Avatar, Back, Empty, Head, classColor, usePages } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Line, Media, Prose } from '../ui/rich';
import { GradeHistory, SentAnswer } from '../student/sheets';
import { AssignmentForm, className } from './forms';

export const REASONS = ['Jawabannya sama dengan siswa lain', 'Salah hitung saat menilai', 'Perbaikannya sudah diterima'];
/** A grade that is already given only changes with a reason, and the student reads it too. */
export const Reason: FC<{ from: number | string; value: string; onChange: (value: string) => void }> = ({ from, value, onChange }) => (
  <div className="als">
    <label htmlFor="reason">Kenapa nilainya berubah dari {from}?</label>
    <input id="reason" type="text" maxLength={300} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Siswa ikut membaca alasan ini" />
    <div className="alp">
      {REASONS.map((r) => (
        <button key={r} type="button" onClick={() => onChange(`${r}.`)}>
          {r}
        </button>
      ))}
    </div>
  </div>
);
export const gradeColor = (value: number | null | undefined) => (value === null || value === undefined ? '' : value >= 85 ? 'n4' : value >= 70 ? 'n3' : value >= 55 ? 'n2' : 'n1');
export const readScore = (value: string) => Number(value.replace(',', '.'));

interface CardProps {
  assignment: Assignment;
  klass: Klass;
  student: Student;
  submission: Submission;
  tail: string;
  onSkip?: () => void;
  onSaved?: () => void;
}
/** The student's own answer and the grade in one place, without leaving the page. */
export const SubmissionCard: FC<CardProps> = ({ assignment: a, klass: k, student, submission: s, tail, onSkip, onSaved }) => {
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const old = lastGrade(s.grades);
  const [score, setScore] = useState(old ? plainNumber(old.score) : '');
  const [note, setNote] = useState(old?.note ?? '');
  const [reason, setReason] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const changed = !!old && score.trim() !== '' && readScore(score) !== old.score;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const value = readScore(score);
    if (!score.trim() || !Number.isFinite(value) || value < 0 || value > a.maxScore) {
      toast(score.trim() ? `Isi nilai 0 sampai ${a.maxScore}.` : 'Pilih atau tulis nilainya dulu.');
      return field.current?.focus();
    }
    if (old && !changed && note.trim() === old.note.trim()) return toast('Belum ada yang berubah.');
    if (changed && !reason.trim()) {
      toast('Tulis dulu alasannya. Siswa akan membacanya.');
      return document.getElementById('reason')?.focus();
    }
    if (!(await act('grade.submission', { submissionId: s.id, score: value, note, reason: old ? reason.trim() || 'Catatannya diperbarui.' : undefined }))) return;
    toast(!old ? `${student.name} mendapat ${plainNumber(value)}.` : changed ? `Nilai ${student.name} berubah dari ${plainNumber(old.score)} jadi ${plainNumber(value)}.` : 'Catatannya disimpan.');
    setReason('');
    onSaved?.();
  };
  return (
    <article className="kn1" style={tint(classColor(k))}>
      <header>
        <Avatar name={student.name} photo={student.photo} color={classColor(k)} />
        <div>
          <h3>{student.name}</h3>
          <p>
            <Line>{a.title}</Line>, {k.name}
          </p>
        </div>
        <small>{tail}</small>
      </header>
      <div className="jwb2">
        {s.late && <p className="tlt">Dikumpulkan terlambat{s.at ? `, ${whenInside(s.at)}` : ''}.</p>}
        <SentAnswer body={s.body} links={s.links} />
        {!s.body && !s.links.length && <p className="p">Jawabannya kosong.</p>}
      </div>
      <form className="frm" onSubmit={(e) => void save(e)}>
        <div className="nn">
          <label htmlFor="score">Nilai</label>
          <div className="nnp">
            {[1, 0.9, 0.8, 0.7, 0.6].map((part) => {
              const v = plainNumber(Math.round(a.maxScore * part));
              return (
                <button key={part} type="button" aria-pressed={score === v} onClick={() => setScore(v)}>
                  {v}
                </button>
              );
            })}
          </div>
          <input ref={field} id="score" type="text" inputMode="decimal" maxLength={6} value={score} onChange={(e) => setScore(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="lain" aria-label={`Nilai, 0 sampai ${a.maxScore}`} />
        </div>
        <label className="sr" htmlFor="note">
          Catatan untuk siswa
        </label>
        <textarea id="note" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Catatan untuk ${student.name.split(' ')[0]}, boleh dikosongkan`} />
        {changed && <Reason from={plainNumber(old!.score)} value={reason} onChange={setReason} />}
        <div className="br2">
          <button className="btn" disabled={busy}>
            {old ? 'Simpan perubahan' : 'Simpan nilai'}
          </button>
          {onSkip && (
            <button type="button" className="btn l" onClick={onSkip}>
              Lewati dulu
            </button>
          )}
        </div>
      </form>
      <GradeHistory grades={s.grades} color={classColor(k)} />
    </article>
  );
};

/** Answers from every class on one stack, oldest first. */
export const GradingStack: FC = () => {
  const room = useRoom();
  const classes = byId(room.classes);
  const waiting = room.assignments.filter((a) => a.submitted > a.graded && classes.get(a.classId) && !classes.get(a.classId)!.archived);
  const total = waiting.reduce((n, a) => n + a.submitted - a.graded, 0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  const a = waiting[at % Math.max(1, waiting.length)];
  const { data } = useView(a ? 'submissions' : null, { id: a?.id });
  if (!a)
    return (
      <div className="hbs bsr2">
        <Board spec={text('0')} color="biru" cell={[9, 6]} />
        <div>
          <h3>Semua jawaban sudah dinilai.</h3>
          <p className="p">Jawaban baru akan muncul di sini satu per satu.</p>
        </div>
      </div>
    );
  const queue = (data?.submissions ?? []).filter((s) => !s.grades.length);
  const s = queue.find((x) => !skipped.includes(x.id)) ?? queue[0];
  const student = data?.students.find((x) => x.id === s?.studentId);
  if (!s || !student) return <div className="tmp skn" aria-busy="true" />;
  const skip = () => {
    const left = queue.filter((x) => x.id !== s.id && !skipped.includes(x.id));
    if (left.length || waiting.length === 1) return setSkipped(left.length ? [...skipped, s.id] : [s.id]);
    setSkipped([]);
    setAt(at + 1);
  };
  return (
    <div className="tmp" style={{ '--s': Math.min(2, total - 1) } as React.CSSProperties}>
      <SubmissionCard key={s.id} assignment={a} klass={classes.get(a.classId)!} student={student} submission={s} tail={total > 1 ? `${total} menunggu` : 'Yang terakhir'} onSkip={total > 1 ? skip : undefined} />
    </div>
  );
};

export const GradingPage: FC<{ id: string; student?: string }> = ({ id, student: wanted }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { open, toast } = useSheet();
  const a = room.assignments.find((x) => x.id === id);
  const k = room.classes.find((x) => x.id === a?.classId);
  const { data, error } = useView(a ? 'submissions' : null, { id });
  const [chosen, setChosen] = useState<string | null>(wanted ?? null);
  if (!a || !k)
    return (
      <Page title="Menilai" scene="teacherGrading">
        <Back href="/teacher">Beranda</Back>
        <Empty board={text('?')} color="ungu" title="Tugas ini tidak ada." action={<Link className="btn" href="/teacher/kelas">Lihat kelasmu</Link>}>
          Mungkin sudah dihapus, atau ada di kelas guru lain.
        </Empty>
      </Page>
    );
  const people = byId(data?.students ?? []);
  const sent = (data?.submissions ?? [])
    .filter((s) => people.has(s.studentId))
    .sort((x, y) => Number(x.grades.length > 0) - Number(y.grades.length > 0) || people.get(x.studentId)!.name.localeCompare(people.get(y.studentId)!.name));
  const missing = (data?.students ?? []).filter((p) => !sent.some((s) => s.studentId === p.id));
  const now = Math.max(0, sent.findIndex((s) => s.studentId === chosen));
  const s = sent[now];
  const ungraded = sent.filter((x) => !x.grades.length).length;
  const page = Math.floor(now / 5);
  const go = (i: number) => sent[i] && setChosen(sent[i].studentId);
  return (
    <Page title={a.title} scene="teacherGrading">
      <Back href={`/teacher/kelas/${k.id}`}>{className(k)}</Back>
      <Head
        title={<Line>{a.title}</Line>}
        end={
          <>
            {missing.length > 0 && a.status === 'published' && (
              <button
                type="button"
                className="btn l"
                disabled={busy}
                onClick={async () => {
                  const done = await act('assignment.remind', { id });
                  if (done) toast(`Pengingat terkirim ke ${done.sent} siswa.`);
                }}>
                <Icon name="bell" />
                Ingatkan {missing.length} yang belum
              </button>
            )}
            <button type="button" className="btn l" onClick={() => open(<AssignmentForm id={id} />, 'lbr2')}>
              Atur tugas
            </button>
          </>
        }>
        {a.status === 'draft' ? 'Masih draf, siswa belum melihatnya. ' : `${sent.length} dari ${k.students} terkumpul${ungraded ? `, ${ungraded} belum dinilai` : sent.length ? ', semuanya sudah dinilai' : ''}. `}
        {a.dueAt ? `Tenggat ${whenInside(a.dueAt)}.` : 'Tanpa batas waktu.'}
      </Head>
      {s ? (
        <div className="mnl">
          <div>
            <ul className="mnn">
              {sent.slice(page * 5, page * 5 + 5).map((x) => {
                const g = lastGrade(x.grades);
                return (
                  <li key={x.id}>
                    <button type="button" aria-current={x === s ? 'true' : undefined} onClick={() => setChosen(x.studentId)}>
                      <span className={`o ${g ? 'ok' : ''}`} />
                      <span>{people.get(x.studentId)!.name}</span>
                      <em className={gradeColor(g ? percent(g) : null)}>{g ? plainNumber(g.score) : ''}</em>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="pgr">
              <button type="button" aria-label="Siswa sebelumnya" disabled={!now} onClick={() => go(now - 1)}>
                <Icon name="left" />
              </button>
              <span>
                {now + 1} dari {sent.length}
              </span>
              <button type="button" aria-label="Siswa berikutnya" disabled={now >= sent.length - 1} onClick={() => go(now + 1)}>
                <Icon name="right" />
              </button>
            </div>
            <details>
              <summary>Perintah tugasnya</summary>
              {a.instructions ? <Prose text={a.instructions} /> : <p className="p">Tidak ada perintah tertulis.</p>}
              <Media blocks={a.media} />
            </details>
            <Missing students={missing} />
          </div>
          <SubmissionCard
            key={`${s.id}${s.grades.length}`}
            assignment={a}
            klass={k}
            student={people.get(s.studentId)!}
            submission={s}
            tail={s.at ? ago(s.at) : ''}
            onSaved={() => {
              const next = sent.find((x) => !x.grades.length && x !== s);
              if (!s.grades.length && next) setChosen(next.studentId);
              else setChosen(s.studentId);
            }}
          />
        </div>
      ) : data ? (
        <>
          <Empty board={text('0')} color={classColor(k)} title={isPast(a.dueAt) ? 'Tidak ada yang mengumpulkan.' : 'Belum ada yang mengumpulkan.'}>
            Jawaban siswa akan muncul di sini satu per satu.
          </Empty>
          <Missing students={missing} />
        </>
      ) : (
        <p className="p" role="status">
          {error ? 'Jawabannya belum bisa dibuka. Cek internetmu, halaman ini mencoba lagi sendiri.' : 'Mengambil jawaban siswa.'}
        </p>
      )}
    </Page>
  );
};
const Missing: FC<{ students: Student[] }> = ({ students }) => {
  const [rows, pager] = usePages(students, 8);
  if (!students.length) return null;
  return (
    <details>
      <summary>{students.length} belum mengumpulkan</summary>
      <ul className="nms">
        {rows.map((p) => (
          <li key={p.id}>
            <Link href={`/teacher/messages?dengan=${p.id}`}>{p.name}</Link>
          </li>
        ))}
      </ul>
      {pager}
    </details>
  );
};
