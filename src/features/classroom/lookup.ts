import type { BoardSpec, Assignment, Exam, Grade, Klass, Material, Workspace } from './types';
import { classColor, materialColor } from './ui/kit';
import { clock, dayKey, isPast, today } from './time';

export const percent = (g: Grade) => Math.round((g.score / (g.max || 100)) * 100);
export const lastGrade = (grades: Grade[] | undefined) => grades?.[grades.length - 1];
export const readShare = (m: Material) => (m.sections ? m.read / m.sections : 0);
export const plainNumber = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export type ExamPhase = 'draft' | 'soon' | 'open' | 'over';
/** Where an exam stands for everybody. */
export function phase(e: Exam): ExamPhase {
  if (e.status === 'draft') return 'draft';
  if (e.status === 'closed' || isPast(e.closesAt)) return 'over';
  return e.opensAt && !isPast(e.opensAt) ? 'soon' : 'open';
}
export const finishedAttempts = (e: Exam) => e.attempts.filter((a) => a.status !== 'in_progress');
export const runningAttempt = (e: Exam) => e.attempts.find((a) => a.status === 'in_progress');
/** True when the student still may start or continue. */
export const canTake = (e: Exam) => phase(e) === 'open' && (!!runningAttempt(e) || !e.maxAttempts || finishedAttempts(e).length < e.maxAttempts);
export const attemptGrade = (e: Exam) => lastGrade(finishedAttempts(e).at(-1)?.grades);
const examDay = (e: Exam) => (e.closesAt ? dayKey(e.closesAt) : phase(e) === 'open' ? today() : e.opensAt ? dayKey(e.opensAt) : null);
export const examUntil = (e: Exam) => (e.closesAt ? (dayKey(e.closesAt) === today() ? `Sampai ${clock(e.closesAt)}` : 'Dibuka') : 'Dibuka');

export const missed = (a: Assignment) => !a.submission && isPast(a.dueAt);
export const waits = (a: Assignment) => !a.submission && (!isPast(a.dueAt) || a.allowLate);

export type Target =
  | { sheet: 'assignment' | 'activity' | 'plan' | 'exam'; id: string }
  | { href: string };
export interface AgendaItem {
  key: string;
  day: string;
  time: string;
  title: string;
  sub: string;
  end: string;
  state: '' | 'ok' | 'lw' | 'mn' | 'rc';
  color: string;
  target: Target;
  classId: string | null;
  /** Something the student still has to do. */
  waits: boolean;
  /** What a teacher may drag to another day. */
  move?: { kind: 'activity' | 'assignment'; id: string };
}

export function byId<T extends { id: string }>(items: T[]) {
  return new Map(items.map((x) => [x.id, x]));
}
export const activeClasses = (room: Workspace) => room.classes.filter((k) => !k.archived);
const label = (k: Klass | undefined) => k?.subject ?? 'Kelas';

/** Everything on a student's road: homework, exams, class activities and their own plans. */
export function studentAgenda(room: Workspace): AgendaItem[] {
  const [classes, materials] = [byId(activeClasses(room)), byId(room.materials)];
  const out: AgendaItem[] = [];
  for (const a of room.assignments) {
    const k = classes.get(a.classId);
    if (!k || !a.dueAt) continue;
    const g = lastGrade(a.submission?.grades);
    out.push({
      key: a.id, day: dayKey(a.dueAt), time: clock(a.dueAt), title: a.title, sub: `Tugas ${label(k)}`,
      end: g ? `Nilai ${percent(g)}` : a.submission ? 'Terkirim' : missed(a) ? (a.allowLate ? 'Masih diterima' : 'Terlewat') : clock(a.dueAt),
      state: a.submission ? 'ok' : missed(a) ? 'lw' : '', color: classColor(k), target: { sheet: 'assignment', id: a.id }, classId: k.id, waits: waits(a),
    });
  }
  for (const e of room.exams) {
    const [k, day, p] = [classes.get(e.classId), examDay(e), phase(e)];
    if (!k || !day || p === 'draft') continue;
    const done = finishedAttempts(e).length > 0 && !canTake(e);
    out.push({
      key: e.id, day, time: e.closesAt ? clock(e.closesAt) : '23.59', title: e.title, sub: `Ujian ${label(k)}, ${e.minutes} menit`,
      end: done ? 'Terkirim' : p === 'over' ? 'Sudah ditutup' : p === 'soon' ? `Mulai ${clock(e.opensAt!)}` : examUntil(e),
      state: done ? 'ok' : p === 'open' ? 'mn' : p === 'over' ? 'lw' : '', color: classColor(k), target: { href: done ? `/ujian/${e.id}` : '/ujian' }, classId: k.id, waits: !done && p !== 'over',
    });
  }
  for (const g of room.activities) {
    const k = classes.get(g.classId);
    if (!k) continue;
    const m = g.materialId ? materials.get(g.materialId) : undefined;
    const done = g.kind === 'practice' ? g.result !== null : m ? readShare(m) >= 1 : isPast(g.at);
    out.push({
      key: g.id, day: dayKey(g.at), time: g.kind === 'practice' || g.kind === 'reading' ? '23.59' : clock(g.at), title: g.title, sub: g.note || `${ACTIVITY[g.kind]} ${label(k)}`,
      end: g.kind === 'practice' ? (g.result !== null ? `${g.result} dari 100` : 'Latihan') : g.kind === 'reading' ? (done ? 'Selesai' : 'Bacaan') : clock(g.at),
      state: done ? 'ok' : '', color: classColor(k),
      target: g.kind === 'practice' && g.topicId && g.level ? { href: `/latihan/${g.topicId}/${g.level}` } : m ? { href: `/materi/${m.id}` } : { sheet: 'activity', id: g.id },
      classId: k.id, waits: !done && !(isPast(g.at) && g.kind !== 'practice' && g.kind !== 'reading'),
    });
  }
  for (const p of room.plan) {
    const m = p.materialId ? materials.get(p.materialId) : undefined;
    const done = p.done || (!!m && readShare(m) >= 1);
    out.push({
      key: p.id, day: p.day, time: '~', title: m?.title ?? p.title, sub: 'Rencanamu', end: done ? 'Selesai' : m ? `${m.minutes} menit` : 'Catatanmu',
      state: done ? 'ok' : 'rc', color: m ? materialColor(m) : 'ungu', target: { sheet: 'plan', id: p.id }, classId: null, waits: false,
    });
  }
  return out.sort(inOrder);
}
export const inOrder = (a: AgendaItem, b: AgendaItem) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time);
export const ACTIVITY = { practice: 'Latihan', reading: 'Bacaan', practicum: 'Praktikum', presentation: 'Presentasi', other: 'Kegiatan' } as const;

/** A teacher sees the same road, seen from the front of the classroom. */
export function teacherAgenda(room: Workspace): AgendaItem[] {
  const classes = byId(activeClasses(room));
  const name = (k: Klass) => `${k.subject} ${k.name}`;
  const out: AgendaItem[] = [];
  for (const a of room.assignments) {
    const k = classes.get(a.classId);
    if (!k || !a.dueAt) continue;
    out.push({
      key: a.id, day: dayKey(a.dueAt), time: clock(a.dueAt), title: a.title, sub: name(k), end: a.status === 'draft' ? 'Draf' : `${a.submitted} dari ${k.students} masuk`,
      state: a.status === 'draft' ? 'rc' : a.submitted && a.submitted === a.graded && isPast(a.dueAt) ? 'ok' : '', color: classColor(k), target: { href: `/teacher/nilai/${a.id}` }, classId: k.id,
      waits: a.submitted > a.graded, move: { kind: 'assignment', id: a.id },
    });
  }
  for (const e of room.exams) {
    const [k, day, p] = [classes.get(e.classId), examDay(e), phase(e)];
    if (!k || !day) continue;
    out.push({
      key: e.id, day, time: e.closesAt ? clock(e.closesAt) : '23.59', title: e.title, sub: name(k),
      end: p === 'draft' ? 'Draf' : p === 'open' ? `${e.finished} dari ${k.students} selesai` : p === 'soon' ? `Mulai ${clock(e.opensAt!)}` : e.released ? 'Hasil dibuka' : 'Hasil belum dibuka',
      state: p === 'draft' ? 'rc' : p === 'open' ? 'mn' : p === 'over' ? 'ok' : '', color: classColor(k), target: { href: p === 'draft' ? `/teacher/ujian/buat?id=${e.id}` : `/teacher/ujian/${e.id}` }, classId: k.id, waits: false,
    });
  }
  for (const g of room.activities) {
    const k = classes.get(g.classId);
    if (!k) continue;
    out.push({
      key: g.id, day: dayKey(g.at), time: g.kind === 'practice' || g.kind === 'reading' ? '23.59' : clock(g.at), title: g.title, sub: name(k), end: g.kind === 'practice' || g.kind === 'reading' ? ACTIVITY[g.kind] : clock(g.at),
      state: isPast(g.at) ? 'ok' : '', color: classColor(k), target: { sheet: 'activity', id: g.id }, classId: k.id, waits: false, move: { kind: 'activity', id: g.id },
    });
  }
  return out.sort(inOrder);
}

export interface GradeRow {
  key: string;
  classId: string;
  at: string;
  title: string;
  note: string;
  percent: number;
  target: Target;
}
/** Every grade a student has received, newest first. */
export function gradeRows(room: Workspace): GradeRow[] {
  const out: GradeRow[] = [];
  const changed = (grades: Grade[], or: string) => (grades.length > 1 ? `Berubah dari ${percent(grades[grades.length - 2])}. ${lastGrade(grades)?.reason ?? ''}` : or);
  for (const a of room.assignments) {
    const g = lastGrade(a.submission?.grades);
    if (g) out.push({ key: a.id, classId: a.classId, at: g.at, title: a.title, note: changed(a.submission!.grades, g.note), percent: percent(g), target: { sheet: 'assignment', id: a.id } });
  }
  for (const e of room.exams) {
    const attempt = finishedAttempts(e).at(-1);
    const g = lastGrade(attempt?.grades);
    if (g && e.released) out.push({ key: e.id, classId: e.classId, at: g.at, title: e.title, note: changed(attempt!.grades, 'Lihat yang sudah kamu kuasai.'), percent: percent(g), target: { href: `/ujian/${e.id}` } });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export const letters: BoardSpec = { kind: 'text', text: 'A+' };
