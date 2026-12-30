import { adaptiveScore, isRight, FIRST_LEVEL, secondLevel, thirdLevel, understanding, isFilled } from '@/features/classroom/scoring';
import type { Answer, ExamResults, ExamReview, ExamSheet, Kind } from '@/features/classroom/types';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { asServer, asUser, type Sql } from '../db';
import { id, list, pick, type Input } from '../input';
import { Refused, type Person } from '../session';
import { notify, teachersOf } from './notices';
import { gradesOf, PHOTO } from './workspace';

interface AttemptRow {
  id: string;
  exam_id: string;
  student_id: string;
  status: string;
  started_at: Date;
  mode: 'adaptive' | 'fixed';
  ends_at: Date;
  title: string;
  class_id: string;
  guards: Record<string, unknown>;
  shuffle: boolean;
}
interface AskedRow {
  id: string;
  topic_id: string;
  topic: string;
  level: number;
  kind: Kind;
  content: Record<string, unknown>;
  key: Answer;
  answer: Answer | null;
  is_sure: boolean | null;
  is_marked: boolean;
}

/** Seconds an answer may still arrive after the clock runs out, so a slow connection does not cost marks. */
const GRACE = 20;
const ENDS = `least(a.started_at + make_interval(mins => e.duration_minutes), coalesce(e.closes_at, 'infinity'))`;
const attemptSql = `SELECT a.id, a.exam_id, a.student_id, a.status, a.started_at, e.mode, ${ENDS} AS ends_at, e.title, e.class_id, e.guards, e.shuffle FROM attempts a JOIN exams e ON e.id = a.exam_id`;

const asked = (sql: Sql, attempt: AttemptRow) =>
  sql<AskedRow>(
    `SELECT q.id, q.topic_id, t.name AS topic, q.level, q.kind, q.content, k.answer AS key, x.answer, x.is_sure, coalesce(x.is_marked, false) AS is_marked
       FROM exam_questions q JOIN exam_question_answers k ON k.exam_question_id = q.id LEFT JOIN topics t ON t.id = q.topic_id LEFT JOIN attempt_answers x ON x.exam_question_id = q.id AND x.attempt_id = $1
      WHERE q.exam_id = $2 ORDER BY CASE WHEN $3 THEN md5($1::text || q.id::text) END, q.position`,
    [attempt.id, attempt.exam_id, attempt.shuffle && attempt.mode === 'fixed'],
  );
const shown = (q: AskedRow) => {
  const c = q.content;
  return { id: q.id, kind: q.kind, intro: (c.intro as string) ?? '', stem: c.stem as string, options: (c.options as never) ?? [], media: (c.media as never) ?? [] };
};

/** Works out where an adaptive attempt is from the answers alone, so nothing can be skipped or replayed. */
function position(rows: AskedRow[], attemptId: string) {
  const order: string[] = [];
  for (const r of [...rows].sort((a, b) => (a.topic ?? '').localeCompare(b.topic ?? '', 'id'))) if (!order.includes(r.topic_id)) order.push(r.topic_id);
  const paths = order.map((topicId) => {
    const own = rows.filter((r) => r.topic_id === topicId);
    // Older attempts were answered in this order of levels too: middle, then up or down, then the last step.
    const at = (level: number) => own.filter((r) => r.level === level).sort((a, b) => Number(!!b.answer) - Number(!!a.answer) || (attemptId + a.id < attemptId + b.id ? -1 : 1))[0];
    const steps: Array<{ row: AskedRow; ok: boolean }> = [];
    let next = at(FIRST_LEVEL);
    while (next?.answer && steps.length < 3) {
      steps.push({ row: next, ok: isRight(next.kind, next.key, next.answer) });
      next = steps.length === 1 ? at(secondLevel(steps[0].ok)) : at(thirdLevel(steps[0].ok, steps[1]?.ok ?? false));
    }
    const done = steps.length >= 3 || !next;
    return { topicId, topic: own[0]?.topic ?? 'Kompetensi', steps, next: done ? null : next, sure: steps.find((s) => s.row.is_sure !== null)?.row.is_sure ?? null, done };
  });
  return paths;
}

/** Grades an attempt from the stored answers. Safe to call twice. */
async function finish(sql: Sql, attempt: AttemptRow, status: 'completed' | 'timed_out' | 'terminated', at: Date): Promise<void> {
  const locked = await sql.one<{ status: string }>('SELECT status FROM attempts WHERE id = $1 FOR UPDATE', [attempt.id]);
  if (locked?.status !== 'in_progress') return;
  const rows = await asked(sql, attempt);
  const answered = rows.filter((r) => isFilled(r.answer));
  let score: number;
  let max = 100;
  if (attempt.mode === 'adaptive') {
    const paths = position(rows, attempt.id);
    score = adaptiveScore(paths.map((p) => {
      const path = p.steps.map((s) => ({ level: s.row.level, ok: s.ok }));
      // Questions that were never reached count as wrong, so running out of time cannot raise a score.
      if (!path.length) path.push({ level: FIRST_LEVEL, ok: false });
      if (path.length === 1) path.push({ level: secondLevel(path[0].ok), ok: false });
      if (path.length === 2) path.push({ level: thirdLevel(path[0].ok, path[1].ok), ok: false });
      return path;
    }));
    max = 120;
  } else {
    score = rows.length ? Math.round((rows.filter((r) => isRight(r.kind, r.key, r.answer)).length / rows.length) * 10000) / 100 : 0;
  }
  for (const r of answered) {
    await sql(`INSERT INTO attempt_marks (attempt_id, exam_question_id, is_correct) VALUES ($1, $2, $3) ON CONFLICT (attempt_id, exam_question_id) DO UPDATE SET is_correct = excluded.is_correct`, [attempt.id, r.id, isRight(r.kind, r.key, r.answer)]);
  }
  const speed = await sql.one<{ fast: number; fast_right: number }>(
    `SELECT count(*) FILTER (WHERE x.spent_ms < 3000)::int AS fast, count(*) FILTER (WHERE x.spent_ms < 5000 AND m.is_correct)::int AS fast_right
       FROM attempt_answers x JOIN attempt_marks m USING (attempt_id, exam_question_id) WHERE x.attempt_id = $1 AND x.spent_ms > 0`,
    [attempt.id],
  );
  const signs = [(speed?.fast ?? 0) >= 5 && 'too_fast_multiple', (speed?.fast_right ?? 0) >= 5 && 'all_fast_correct'].filter(Boolean) as string[];
  for (const kind of signs) await sql('INSERT INTO attempt_events (attempt_id, kind) VALUES ($1, $2)', [attempt.id, kind]);
  await sql('UPDATE attempts SET status = $2, finished_at = $3, is_flagged = is_flagged OR $4 WHERE id = $1', [attempt.id, status, at, signs.length > 0]);
  await sql('INSERT INTO grade_entries (attempt_id, score, max_score) VALUES ($1, $2, $3)', [attempt.id, Math.min(score, max), max]);
}

/** An exam left open is graded with the answers that were saved, instead of being stuck or lost. */
export async function closeOverdue(sql: Sql, personId: string, examId?: string): Promise<void> {
  const rows = await sql<AttemptRow>(
    `${attemptSql} WHERE a.status = 'in_progress' AND ${ENDS} + make_interval(secs => ${GRACE}) < now()
       AND ($2::uuid IS NULL OR a.exam_id = $2) AND (a.student_id = $1 OR EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = e.class_id AND m.user_id = $1 AND m.role = 'teacher')) FOR UPDATE OF a SKIP LOCKED`,
    [personId, examId ?? null],
  );
  for (const a of rows) await finish(sql, a, 'timed_out', a.ends_at);
}

async function mine(sql: Sql, attemptId: string, personId: string): Promise<AttemptRow> {
  const attempt = await sql.one<AttemptRow>(`${attemptSql} WHERE a.id = $1 AND a.student_id = $2 FOR UPDATE OF a`, [attemptId, personId]);
  if (!attempt) throw new Refused('Ujian ini tidak ditemukan.', 404);
  return attempt;
}
const open = (a: AttemptRow) => a.status === 'in_progress' && Date.now() < a.ends_at.getTime() + GRACE * 1000;

async function sheet(sql: Sql, attempt: AttemptRow): Promise<ExamSheet> {
  const rows = await asked(sql, attempt);
  const extra = await sql.one<{ leaves: number; name: string }>(
    `SELECT (SELECT count(*)::int FROM attempt_events WHERE attempt_id = $1 AND kind = 'left') AS leaves, c.subject || ' ' || c.name AS name FROM classes c WHERE c.id = $2`,
    [attempt.id, attempt.class_id],
  );
  const base = {
    attemptId: attempt.id, examId: attempt.exam_id, title: attempt.title, className: extra?.name ?? '', mode: attempt.mode, guards: attempt.guards, endsAt: attempt.ends_at.toISOString(),
    now: new Date().toISOString(), leaves: extra?.leaves ?? 0, finished: attempt.status !== 'in_progress',
  };
  if (attempt.mode === 'fixed') return { ...base, step: null, questions: rows.map((r) => ({ ...shown(r), answer: r.answer, marked: r.is_marked })) };
  const paths = position(rows, attempt.id);
  const index = paths.findIndex((p) => !p.done || (p.steps.length > 0 && p.sure === null));
  if (index < 0) return { ...base, step: null, questions: [] };
  const p = paths[index];
  return {
    ...base,
    questions: p.next ? [{ ...shown(p.next), answer: null, marked: false }] : [],
    step: { topic: p.topic, topicNumber: index + 1, topics: paths.length, stage: p.next ? ((p.steps.length + 1) as 1 | 2 | 3) : 'sure' },
  };
}

export const examActions = {
  /** Looks up a code without starting, so the student first sees which exam it is. */
  async 'exam.find'(person: Person, input: Input) {
    const code = String(input.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,10}$/.test(code)) return { state: 'unknown' as const };
    const limit = await consumeRateLimit(`exam_token:${person.uid}`, 15, 10 * 60_000);
    if (!limit.allowed) throw new Refused(`Terlalu banyak mencoba kode. Coba lagi ${Math.ceil(limit.retryAfterSec / 60)} menit lagi.`, 429);
    return asServer(async (sql) => {
      const exam = await sql.one(
        `SELECT e.id, e.status, e.opens_at, e.closes_at, e.max_attempts, m.user_id IS NOT NULL AS member, c.archived_at,
                (SELECT count(*)::int FROM attempts a WHERE a.exam_id = e.id AND a.student_id = $2 AND a.status <> 'in_progress') AS used,
                EXISTS (SELECT 1 FROM attempts a WHERE a.exam_id = e.id AND a.student_id = $2 AND a.status = 'in_progress') AS running
           FROM exam_codes x JOIN exams e ON e.id = x.exam_id JOIN classes c ON c.id = e.class_id
           LEFT JOIN class_members m ON m.class_id = e.class_id AND m.user_id = $2 AND m.role = 'student' AND m.left_at IS NULL WHERE x.code = $1`,
        [code, person.id],
      );
      if (!exam) return { state: 'unknown' as const };
      if (!exam.member) return { state: 'outside' as const };
      const now = Date.now();
      if (exam.status !== 'active' || exam.archived_at || (exam.closes_at && now >= exam.closes_at.getTime())) return { state: 'closed' as const };
      if (exam.opens_at && now < exam.opens_at.getTime()) return { state: 'early' as const, opensAt: exam.opens_at.toISOString() };
      if (exam.max_attempts > 0 && exam.used >= exam.max_attempts && !exam.running) return { state: 'used' as const };
      return { state: 'ok' as const, examId: exam.id as string, resume: exam.running as boolean };
    });
  },

  async 'exam.start'(person: Person, input: Input) {
    const found = await examActions['exam.find'](person, input);
    if (found.state !== 'ok') throw new Refused('Ujian ini belum bisa dibuka. Cek kodenya lagi.');
    return asServer(async (sql) => {
      await closeOverdue(sql, person.id, found.examId);
      await sql('SELECT pg_advisory_xact_lock(hashtext($1))', [`${found.examId}:${person.id}`]);
      let attempt = await sql.one<{ id: string }>(`SELECT id FROM attempts WHERE exam_id = $1 AND student_id = $2 AND status = 'in_progress'`, [found.examId, person.id]);
      if (!attempt) {
        attempt = await sql.one<{ id: string }>(
          `INSERT INTO attempts (exam_id, student_id, number) SELECT e.id, $2, coalesce(max(a.number), 0) + 1 FROM exams e LEFT JOIN attempts a ON a.exam_id = e.id AND a.student_id = $2
            WHERE e.id = $1 GROUP BY e.id HAVING e.max_attempts = 0 OR count(a.id) < e.max_attempts RETURNING id`,
          [found.examId, person.id],
        );
      }
      if (!attempt) throw new Refused('Kesempatanmu untuk ujian ini sudah habis.');
      return sheet(sql, await mine(sql, attempt.id, person.id));
    });
  },

  /** Reopens a running attempt after a reload. */
  'exam.resume': (person: Person, input: Input) =>
    asServer(async (sql) => {
      await closeOverdue(sql, person.id);
      const attempt = await sql.one<AttemptRow>(`${attemptSql} WHERE a.exam_id = $1 AND a.student_id = $2 ORDER BY a.number DESC LIMIT 1`, [id(input.examId, 'Ujian'), person.id]);
      if (!attempt) throw new Refused('Kamu belum mulai ujian ini.', 404);
      return sheet(sql, attempt);
    }),

  'exam.save': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const attempt = await mine(sql, id(input.attemptId, 'Ujian'), person.id);
      if (!open(attempt)) throw new Refused('Waktunya sudah habis. Jawaban yang tersimpan sudah dinilai.', 409);
      const given = list(input.answers).slice(0, 300) as Array<Record<string, unknown>>;
      if (attempt.mode === 'adaptive') {
        const rows = await asked(sql, attempt);
        const now = position(rows, attempt.id).find((p) => !p.done || (p.steps.length > 0 && p.sure === null));
        const one = given[0];
        // One answer per question, and only for the question that is on screen.
        if (!one || !now?.next || now.next.id !== one.questionId) return sheet(sql, attempt);
        const answer = list(one.answer).map(String).slice(0, 10);
        if (!isFilled(answer)) throw new Refused('Pilih jawabannya dulu.');
        await sql(`INSERT INTO attempt_answers (attempt_id, exam_question_id, answer, spent_ms) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [attempt.id, now.next.id, JSON.stringify(answer), Number(one.spent) || null]);
        return sheet(sql, attempt);
      }
      for (const one of given) {
        const answer = one.answer === null ? null : list(one.answer).map((a) => String(a).slice(0, 500)).slice(0, 10);
        await sql(
          `INSERT INTO attempt_answers (attempt_id, exam_question_id, answer, is_marked, spent_ms) SELECT $1, q.id, $3, $4, $5 FROM exam_questions q WHERE q.id = $2 AND q.exam_id = $6
           ON CONFLICT (attempt_id, exam_question_id) DO UPDATE SET answer = excluded.answer, is_marked = excluded.is_marked, spent_ms = greatest(attempt_answers.spent_ms, excluded.spent_ms), saved_at = now()`,
          [attempt.id, id(one.questionId, 'Soal'), answer && JSON.stringify(answer), one.marked === true, Number(one.spent) || null, attempt.exam_id],
        );
      }
      return { saved: given.length };
    }),

  'exam.sure': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const attempt = await mine(sql, id(input.attemptId, 'Ujian'), person.id);
      if (!open(attempt)) throw new Refused('Waktunya sudah habis. Jawaban yang tersimpan sudah dinilai.', 409);
      const now = position(await asked(sql, attempt), attempt.id).find((p) => p.done && p.steps.length > 0 && p.sure === null);
      if (now) await sql('UPDATE attempt_answers SET is_sure = $3 WHERE attempt_id = $1 AND exam_question_id = ANY($2::uuid[])', [attempt.id, now.steps.map((s) => s.row.id), input.sure === true]);
      return sheet(sql, attempt);
    }),

  /** Leaving the exam screen. The limit is checked here, not in the browser. */
  'exam.event': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const attempt = await mine(sql, id(input.attemptId, 'Ujian'), person.id);
      if (attempt.status !== 'in_progress') return { leaves: 0, finished: true };
      await sql('INSERT INTO attempt_events (attempt_id, kind) VALUES ($1, $2)', [attempt.id, pick(input.kind, ['left', 'offline', 'copy'] as const, 'Kejadian')]);
      const n = await sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM attempt_events WHERE attempt_id = $1 AND kind = 'left'`, [attempt.id]);
      const max = Number(attempt.guards.maxLeaves) || 0;
      if (max > 0 && (n?.n ?? 0) > max) {
        await finish(sql, attempt, 'terminated', new Date());
        return { leaves: n?.n ?? 0, finished: true };
      }
      return { leaves: n?.n ?? 0, finished: false };
    }),

  'exam.submit': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const attempt = await mine(sql, id(input.attemptId, 'Ujian'), person.id);
      if (attempt.status === 'in_progress') {
        const late = Date.now() > attempt.ends_at.getTime();
        await finish(sql, attempt, late ? 'timed_out' : 'completed', late ? attempt.ends_at : new Date());
        await notify(sql, await teachersOf(sql, attempt.class_id), {
          kind: 'exam', title: 'Siswa selesai ujian', body: attempt.title, link: `/teacher/ujian/${attempt.exam_id}`, key: `exam-done:${attempt.exam_id}`,
        });
      }
      return { examId: attempt.exam_id };
    }),
};

export const examViews = {
  'exam.review': (person: Person, input: Input): Promise<ExamReview> =>
    asServer(async (sql) => {
      const examId = id(input.id, 'Ujian');
      const attempt = await sql.one<AttemptRow & { released: boolean }>(
        `SELECT a.id, a.exam_id, a.class_id, a.title, a.mode, a.shuffle, a.released FROM (${attemptSql.replace('SELECT', 'SELECT e.results_released_at IS NOT NULL AS released, a.number,')} WHERE a.exam_id = $1 AND a.student_id = $2 AND a.status <> 'in_progress') a ORDER BY a.number DESC LIMIT 1`,
        [examId, person.id],
      );
      if (!attempt) throw new Refused('Kamu belum mengerjakan ujian ini.', 404);
      const head = { examId, title: attempt.title, classId: attempt.class_id, released: attempt.released };
      if (!attempt.released) return { ...head, grades: [], questions: [] };
      const grades = await sql.one<{ grades: ExamReview['grades'] }>(`SELECT ${gradesOf('attempt_id', '$1')} AS grades`, [attempt.id]);
      const rows = await sql(
        `SELECT q.id, q.kind, q.content, q.topic_id AS "topicId", t.name AS topic, k.answer AS correct, k.explanation, k.media AS "explanationMedia", x.answer, coalesce(m.is_correct, false) AS ok, x.is_sure AS sure
           FROM exam_questions q JOIN exam_question_answers k ON k.exam_question_id = q.id LEFT JOIN topics t ON t.id = q.topic_id
           LEFT JOIN attempt_answers x ON x.exam_question_id = q.id AND x.attempt_id = $1 LEFT JOIN attempt_marks m ON m.exam_question_id = q.id AND m.attempt_id = $1
          WHERE q.exam_id = $2 AND ($3 OR x.answer IS NOT NULL) ORDER BY q.position`,
        [attempt.id, examId, attempt.mode === 'fixed'],
      );
      return { ...head, grades: grades?.grades ?? [], questions: rows.map(({ content, ...r }) => ({ intro: '', options: [], media: [], ...content, ...r })) as unknown as ExamReview['questions'] };
    }),

  async 'exam.results'(person: Person, input: Input): Promise<ExamResults> {
    const examId = id(input.id, 'Ujian');
    await asServer((sql) => closeOverdue(sql, person.id, examId));
    return asUser(person.id, async (sql) => {
      const exam = await sql.one<{ class_id: string; mode: string }>(`SELECT class_id, mode FROM exams WHERE id = $1 AND in_class(class_id, 'teacher')`, [examId]);
      if (!exam) throw new Refused('Ujian ini tidak ditemukan.', 404);
      const questions = await sql(
        `SELECT q.id, q.kind, q.content, q.topic_id AS "topicId", q.level, t.name AS topic, k.answer AS correct, k.explanation FROM exam_questions q JOIN exam_question_answers k ON k.exam_question_id = q.id LEFT JOIN topics t ON t.id = q.topic_id WHERE q.exam_id = $1 ORDER BY q.position`,
        [examId],
      );
      const answers = await sql<{ attempt_id: string; qid: string; answer: Answer | null; sure: boolean | null; ok: boolean | null; topic: string | null; level: number; ms: number | null }>(
        `SELECT x.attempt_id, x.exam_question_id AS qid, x.answer, x.is_sure AS sure, m.is_correct AS ok, t.name AS topic, q.level, x.spent_ms AS ms FROM attempt_answers x JOIN attempts a ON a.id = x.attempt_id JOIN exam_questions q ON q.id = x.exam_question_id
           LEFT JOIN topics t ON t.id = q.topic_id LEFT JOIN attempt_marks m ON m.attempt_id = x.attempt_id AND m.exam_question_id = x.exam_question_id WHERE a.exam_id = $1 ORDER BY x.saved_at, q.position`,
        [examId],
      );
      const attempts = await sql(
        `SELECT a.id, a.student_id AS "studentId", u.display_name AS name, ${PHOTO('u')} AS photo, a.number, a.status, a.started_at AS "startedAt", a.finished_at AS "finishedAt", ${gradesOf('attempt_id', 'a.id')} AS grades,
                round(extract(epoch FROM a.finished_at - a.started_at) / 60)::int AS minutes, coalesce((SELECT array_agg(v.kind ORDER BY v.happened_at) FROM attempt_events v WHERE v.attempt_id = a.id), '{}') AS events
           FROM attempts a JOIN users u ON u.id = a.student_id WHERE a.exam_id = $1 ORDER BY u.display_name, a.number`,
        [examId],
      );
      const absent = await sql(
        `SELECT u.id, u.display_name AS name, u.email, ${PHOTO('u')} AS photo, m.joined_at AS "joinedAt" FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = $1 AND m.role = 'student' AND m.left_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.exam_id = $2 AND a.student_id = u.id) ORDER BY u.display_name`,
        [exam.class_id, examId],
      );
      const topics = new Set(questions.map((q) => q.topicId)).size;
      const ORDER = [FIRST_LEVEL, 2, 6, 1, 3, 5, 7];
      return {
        questions: questions.map(({ content, ...q }) => {
          const own = answers.filter((a) => a.qid === q.id && isFilled(a.answer));
          const picks: Record<string, number> = {};
          for (const a of own) for (const k of a.answer ?? []) picks[k] = (picks[k] ?? 0) + 1;
          return { intro: '', options: [], media: [], ...content, ...q, answered: own.length, right: own.filter((a) => a.ok).length, picks, sure: own.filter((a) => a.sure && !a.ok).length };
        }),
        attempts: attempts.map((a) => {
          const own = answers.filter((x) => x.attempt_id === a.id && isFilled(x.answer));
          const grade = a.grades.at(-1);
          const byTopic = new Map<string, typeof own>();
          if (exam.mode === 'adaptive') for (const x of own) byTopic.set(x.topic ?? 'Kompetensi', [...(byTopic.get(x.topic ?? 'Kompetensi') ?? []), x]);
          return {
            ...a, percent: grade ? Math.round((grade.score / grade.max) * 100) : null, answered: own.length, total: exam.mode === 'adaptive' ? topics * 3 : questions.length, right: own.filter((x) => x.ok).length,
            answers: own.map((x) => ({ questionId: x.qid, answer: x.answer, ok: !!x.ok, sure: x.sure, ms: x.ms })),
            categories: [...byTopic].map(([topic, xs]) => ({ topic, category: understanding(xs.sort((p, q) => ORDER.indexOf(p.level) - ORDER.indexOf(q.level)).map((x) => !!x.ok), xs[0].sure) })),
          };
        }),
        absent,
      } as unknown as ExamResults;
    });
  },
};
