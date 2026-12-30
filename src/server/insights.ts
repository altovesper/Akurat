import { asServer, type Sql } from './db';
import { itemStatistics, reliability, summarize, type Block, type ItemStat } from '@/lib/item-statistics';

const ZONE = 'Asia/Jakarta';
/** Legacy documents keep a time as {seconds} or {_seconds}. */
const at = (field: string) => `to_timestamp(coalesce(data->'${field}'->>'seconds', data->'${field}'->>'_seconds')::float8)`;
const num = (v: unknown) => Number(v ?? 0);

/* ---------- home ---------- */

/** Everything that happened, per day, for this period and the one before it. */
const EVENTS = `
  SELECT 'accounts' AS kind, created_at AS t FROM users
  UNION ALL SELECT 'participants', ${at('createdAt')} FROM documents WHERE collection = 'exam_users'
  UNION ALL SELECT 'school', started_at FROM attempts
  UNION ALL SELECT 'exam', coalesce(${at('startedAt')}, ${at('createdAt')}) FROM documents WHERE collection = 'msat_sessions' AND data->>'status' <> 'cancelled'`;

interface Check {
  key: string;
  count: number;
  title: string;
  detail: string;
  href: string;
  action: string;
}
async function checks(sql: Sql): Promise<Check[]> {
  const row = await sql.one<Record<string, string>>(`SELECT
    (SELECT count(*) FROM schools WHERE archived_at IS NULL) AS schools,
    (SELECT count(*) FROM users u WHERE role = 'teacher' AND is_active AND NOT EXISTS (SELECT 1 FROM school_teachers t WHERE t.user_id = u.id AND t.left_at IS NULL)) AS homeless,
    (SELECT count(*) FROM classes WHERE archived_at IS NULL AND school_id IS NULL) AS loose,
    (SELECT count(*) FROM question_reviews r JOIN questions q ON q.id = r.question_id WHERE r.status = 'pending' AND q.archived_at IS NULL) AS reviews,
    (SELECT count(*) FROM users WHERE role = 'admin' AND is_active) AS admins,
    (SELECT count(*) FROM documents WHERE collection = 'exam_certificates' AND data->>'status' = 'pending_approval') AS certificates,
    (SELECT count(*) FROM documents WHERE collection = 'exam_certificates' AND data->>'status' = 'approved') AS unsent,
    (SELECT count(*) FROM documents WHERE collection = 'msat_sessions' AND data->>'status' = 'completed' AND coalesce(data->'resultsReleasedAt', 'null') = 'null'::jsonb) AS held`);
  const n = (k: string) => num(row?.[k]);
  const list: Array<Check | false> = [
    n('schools') === 0 && { key: 'schools', count: 1, title: 'Belum ada sekolah', detail: 'Guru baru butuh kode sekolah untuk mendaftar.', href: '/admin/schools', action: 'Buat sekolah' },
    n('reviews') > 0 && { key: 'reviews', count: n('reviews'), title: `${n('reviews')} soal diusulkan guru`, detail: 'Kalau disetujui, semua guru bisa memakainya.', href: '/admin/questions?lihat=usulan', action: 'Tinjau' },
    n('certificates') > 0 && { key: 'certificates', count: n('certificates'), title: `${n('certificates')} sertifikat menunggu persetujuan`, detail: 'Peserta baru bisa membukanya setelah disetujui dan dikirim.', href: '/admin/certificates', action: 'Setujui' },
    n('unsent') > 0 && { key: 'unsent', count: n('unsent'), title: `${n('unsent')} sertifikat belum dikirim`, detail: 'Sudah disetujui, tinggal dikirim ke peserta.', href: '/admin/certificates', action: 'Kirim' },
    n('held') > 0 && { key: 'held', count: n('held'), title: `${n('held')} hasil ujian belum dibuka`, detail: 'Peserta sudah selesai tetapi belum bisa melihat nilainya.', href: '/admin/msat/results', action: 'Buka hasil' },
    n('homeless') > 0 && { key: 'homeless', count: n('homeless'), title: `${n('homeless')} guru belum punya sekolah`, detail: 'Selama belum ditempatkan, soalnya tidak bisa dibagikan ke guru lain.', href: '/admin/schools', action: 'Tempatkan' },
    n('loose') > 0 && { key: 'loose', count: n('loose'), title: `${n('loose')} kelas belum terhubung ke sekolah`, detail: 'Tempatkan gurunya di sekolah supaya kelasnya ikut.', href: '/admin/schools', action: 'Periksa' },
    n('admins') < 2 && { key: 'admins', count: 1, title: 'Hanya ada satu admin aktif', detail: 'Bila akun ini terkunci, tidak ada yang bisa mengelola AKURAT.', href: '/admin/access', action: 'Tambah admin' },
  ];
  return list.filter((x): x is Check => !!x);
}

export const overview = (days: number) =>
  asServer(async (sql) => {
    const daily = await sql<{ kind: string; ago: number; n: string }>(
      `WITH events AS (${EVENTS}) SELECT kind, (now() AT TIME ZONE '${ZONE}')::date - (t AT TIME ZONE '${ZONE}')::date AS ago, count(*) AS n FROM events
       WHERE t > now() - make_interval(days => $1 * 2 + 1) GROUP BY 1, 2`,
      [days],
    );
    const today = await sql.one<{ d: string }>(`SELECT to_char(now() AT TIME ZONE '${ZONE}', 'YYYY-MM-DD') AS d`);
    const kinds = ['accounts', 'participants', 'school', 'exam'] as const;
    const series = Object.fromEntries(kinds.map((k) => [k, new Array(days).fill(0)])) as Record<(typeof kinds)[number], number[]>;
    const before = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<(typeof kinds)[number], number>;
    for (const { kind, ago, n } of daily) {
      const k = kind as (typeof kinds)[number];
      if (ago >= 0 && ago < days) series[k][days - 1 - ago] += num(n);
      else if (ago >= days && ago < days * 2) before[k] += num(n);
    }
    const totals = await sql.one<Record<string, string>>(`SELECT
      (SELECT count(*) FROM users WHERE role = 'student') AS students,
      (SELECT count(*) FROM users WHERE role = 'teacher') AS teachers,
      (SELECT count(*) FROM users WHERE role = 'admin') AS admins,
      (SELECT count(*) FROM users WHERE NOT is_active) AS inactive,
      (SELECT count(*) FROM users WHERE last_login_at > now() - interval '7 days') AS week,
      (SELECT count(*) FROM documents WHERE collection = 'exam_users') AS participants,
      (SELECT count(*) FROM schools WHERE archived_at IS NULL) AS schools,
      (SELECT count(*) FROM classes WHERE archived_at IS NULL) AS classes,
      (SELECT count(*) FROM questions WHERE archived_at IS NULL) AS questions,
      (SELECT count(*) FROM materials WHERE archived_at IS NULL) AS materials,
      (SELECT count(*) FROM documents WHERE collection = 'msat_question') AS "examQuestions"`);
    const upcoming = await sql<{ id: string; title: string; code: string; at: Date }>(
      `SELECT id, data->>'title' AS title, data->>'code' AS code, ${at('scheduledAt')} AS at FROM documents WHERE collection = 'msat_access_code' AND ${at('scheduledAt')} > now() ORDER BY at LIMIT 4`,
    );
    const school = await sql.one<{ id: string; title: string; class: string; at: Date }>(
      `SELECT e.id, e.title, c.name AS class, e.opens_at AS at FROM exams e JOIN classes c ON c.id = e.class_id WHERE e.status <> 'closed' AND e.opens_at > now() ORDER BY e.opens_at LIMIT 1`,
    );
    return {
      today: today?.d,
      days,
      series,
      before,
      totals: Object.fromEntries(Object.entries(totals ?? {}).map(([k, v]) => [k, num(v)])),
      checks: await checks(sql),
      upcoming: [...upcoming.map((x) => ({ ...x, at: new Date(x.at).getTime(), kind: 'exam' as const })), ...(school ? [{ ...school, code: school.class, at: new Date(school.at).getTime(), kind: 'school' as const }] : [])].sort((a, b) => a.at - b.at),
    };
  });

/* ---------- results and questions ---------- */

export interface QuestionInfo {
  stem: string;
  options: Record<string, string>;
  key: string;
  place: string;
  /** Where the admin can correct it. */
  bank: 'question_bank' | 'exam_questions' | 'msat_question' | null;
}
const RANK: Record<ItemStat['verdict'], number> = { key: 0, hard: 1, weak: 2, easy: 3, thin: 5, good: 4 };
function quality(blocks: Block[], info: Map<string, QuestionInfo>) {
  const items = itemStatistics(blocks)
    .filter((i) => info.has(i.id))
    .sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || (a.r ?? 1) - (b.r ?? 1))
    .map((i) => ({ ...i, ...info.get(i.id)! }));
  const forms = reliability(blocks);
  const people = forms.reduce((sum, f) => sum + f.n, 0);
  return { items, forms, kr20: people ? Math.round((forms.reduce((sum, f) => sum + f.kr20 * f.n, 0) / people) * 100) / 100 : null };
}

const TOPIC = (code: string) => code.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const schoolInsights = (examId?: string) =>
  asServer(async (sql) => {
    const attempts = await sql<{ id: string; exam_id: string; status: string; score: number | null }>(
      `SELECT a.id, a.exam_id, a.status, g.score * 100 / g.max_score AS score FROM attempts a
       LEFT JOIN LATERAL (SELECT score, max_score FROM grade_entries WHERE attempt_id = a.id ORDER BY revision DESC LIMIT 1) g ON true
       WHERE $1::uuid IS NULL OR a.exam_id = $1 ORDER BY a.started_at DESC LIMIT 6000`,
      [examId ?? null],
    );
    const exams = await sql<{ id: string; title: string; class: string; teacher: string; at: Date | null; mode: string; form: string }>(
      `SELECT e.id, e.title, c.name AS class, u.display_name AS teacher, coalesce(e.opens_at, e.created_at) AS at, e.mode,
        (SELECT string_agg(coalesce(q.question_id, q.id)::text, ',' ORDER BY coalesce(q.question_id, q.id)) FROM exam_questions q WHERE q.exam_id = e.id) AS form
       FROM exams e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = e.created_by WHERE $1::uuid IS NULL OR e.id = $1`,
      [examId ?? null],
    );
    const formOf = new Map(exams.map((e) => [e.id, e.mode === 'fixed' ? e.form : null]));
    const ids = attempts.filter((a) => a.status !== 'in_progress').map((a) => a.id);
    const marks = await sql<{ attempt_id: string; item: string; right: boolean; option: string | null; ms: number | null }>(
      `SELECT m.attempt_id, coalesce(q.question_id, q.id) AS item, m.is_correct AS right, s.answer->>0 AS option, s.spent_ms AS ms
       FROM attempt_marks m JOIN attempt_answers s USING (attempt_id, exam_question_id) JOIN exam_questions q ON q.id = m.exam_question_id
       WHERE m.attempt_id = ANY($1::uuid[])`,
      [ids],
    );
    const examOf = new Map(attempts.map((a) => [a.id, a.exam_id]));
    const blocks = new Map<string, Block>();
    for (const m of marks) {
      const block = blocks.get(m.attempt_id) ?? { form: formOf.get(examOf.get(m.attempt_id)!) ?? m.attempt_id, answers: [] };
      block.answers.push({ item: m.item, right: m.right, option: m.option, ms: m.ms });
      blocks.set(m.attempt_id, block);
    }
    const questions = await sql<{ id: string; stem: string; options: Array<{ key: string; text: string }>; key: string; topic: string; bank: string | null }>(
      `SELECT DISTINCT ON (coalesce(q.question_id, q.id)) coalesce(q.question_id, q.id) AS id, q.content->>'stem' AS stem, q.content->'options' AS options, a.answer->>0 AS key, t.name AS topic,
        CASE WHEN b.id IS NOT NULL THEN 'question_bank' END AS bank
       FROM exam_questions q JOIN exam_question_answers a ON a.exam_question_id = q.id LEFT JOIN topics t ON t.id = q.topic_id LEFT JOIN questions b ON b.id = q.question_id
       WHERE coalesce(q.question_id, q.id) = ANY($1::uuid[])`,
      [Array.from(new Set(marks.map((m) => m.item)))],
    );
    const info = new Map(questions.map((q) => [q.id, { stem: q.stem, options: Object.fromEntries((q.options ?? []).map((o) => [o.key, o.text])), key: q.key, place: q.topic ?? 'Tanpa topik', bank: q.bank as QuestionInfo['bank'] }]));
    const scores = attempts.filter((a) => a.score !== null).map((a) => Math.round(num(a.score)));
    return {
      summary: summarize(scores),
      scores,
      status: attempts.reduce<Record<string, number>>((all, a) => ({ ...all, [a.status]: (all[a.status] ?? 0) + 1 }), {}),
      exams: exams
        .map((e) => {
          const own = attempts.filter((a) => a.exam_id === e.id && a.score !== null).map((a) => Math.round(num(a.score)));
          return { id: e.id, title: e.title, place: e.class, person: e.teacher, at: e.at ? new Date(e.at).getTime() : null, summary: summarize(own) };
        })
        .filter((e) => e.summary)
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
      ...quality(Array.from(blocks.values()), info),
    };
  });

interface StageAnswer {
  questionId: string;
  isCorrect: boolean;
  selectedAnswer: string | null;
  cognitiveDomain: string;
  timeSpentMs: number;
}
interface Stage {
  stageNumber: number;
  stageDifficulty: string;
  passed: boolean;
  totalCorrect: number;
  questions: StageAnswer[];
}
export const examInsights = (examId?: string) =>
  asServer(async (sql) => {
    const sessions = await sql<{ id: string; exam: string; status: string; score: number | null; grade: string | null; stages: Stage[] | null }>(
      `SELECT id, data->>'examId' AS exam, data->>'status' AS status, (data->>'finalScore')::float8 AS score, data->>'predikat' AS grade, data->'stageResponses' AS stages
       FROM documents WHERE collection = 'msat_sessions' AND data->>'status' <> 'cancelled' AND ($1::text IS NULL OR data->>'examId' = $1) ORDER BY created_at DESC LIMIT 3000`,
      [examId ?? null],
    );
    const exams = await sql<{ id: string; title: string; code: string; at: Date | null }>(
      `SELECT id, data->>'title' AS title, data->>'code' AS code, coalesce(${at('scheduledAt')}, ${at('createdAt')}) AS at FROM documents WHERE collection = 'msat_access_code' AND ($1::text IS NULL OR id = $1)`,
      [examId ?? null],
    );
    const blocks: Block[] = [];
    const path: Record<string, number> = {};
    const domains: Record<string, [number, number]> = { knowing: [0, 0], applying: [0, 0], reasoning: [0, 0] };
    for (const s of sessions) {
      let trail = '';
      for (const stage of s.stages ?? []) {
        trail += (trail ? '>' : '') + stage.stageDifficulty;
        path[trail] = (path[trail] ?? 0) + 1;
        blocks.push({
          form: stage.questions.map((q) => q.questionId).sort().join(','),
          answers: stage.questions.map((q) => ({ item: q.questionId, right: !!q.isCorrect, option: q.selectedAnswer, ms: q.timeSpentMs })),
        });
        for (const q of stage.questions) {
          const d = domains[q.cognitiveDomain];
          if (d) {
            d[0] += Number(!!q.isCorrect);
            d[1]++;
          }
        }
      }
      if (s.status === 'completed' && s.stages?.length === 3) {
        const key = `${trail}>${s.stages[2].passed ? 'lulus' : 'belum'}`;
        path[key] = (path[key] ?? 0) + 1;
      }
    }
    const questions = await sql<{ id: string; stem: string; options: Record<string, string>; key: string; stage: string; topic: string }>(
      `SELECT id, data->>'stem' AS stem, data->'options' AS options, data->>'correctAnswer' AS key, data->>'stage' AS stage, data->>'topic' AS topic FROM documents WHERE collection = 'msat_question' AND id = ANY($1::text[])`,
      [Array.from(new Set(blocks.flatMap((b) => b.answers.map((a) => a.item))))],
    );
    const info = new Map(questions.map((q) => [q.id, { stem: q.stem, options: q.options ?? {}, key: q.key, place: `Tahap ${q.stage}, ${TOPIC(q.topic ?? '')}`, bank: 'msat_question' as const }]));
    const done = sessions.filter((s) => s.status === 'completed' && s.score !== null);
    const scores = done.map((s) => Math.round(num(s.score)));
    return {
      summary: summarize(scores),
      scores,
      status: sessions.reduce<Record<string, number>>((all, s) => ({ ...all, [s.status]: (all[s.status] ?? 0) + 1 }), {}),
      grades: done.reduce<Record<string, number>>((all, s) => (s.grade ? { ...all, [s.grade]: (all[s.grade] ?? 0) + 1 } : all), {}),
      path,
      domains: Object.fromEntries(Object.entries(domains).map(([k, [right, all]]) => [k, all ? Math.round((right / all) * 100) : null])),
      exams: exams
        .map((e) => ({ id: e.id, title: e.title, place: e.code, person: '', at: e.at ? new Date(e.at).getTime() : null, summary: summarize(done.filter((s) => s.exam === e.id).map((s) => Math.round(num(s.score)))) }))
        .filter((e) => e.summary)
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
      ...quality(blocks, info),
    };
  });

export type Overview = Awaited<ReturnType<typeof overview>>;
export type SchoolInsights = Awaited<ReturnType<typeof schoolInsights>>;
export type ExamInsights = Awaited<ReturnType<typeof examInsights>>;
