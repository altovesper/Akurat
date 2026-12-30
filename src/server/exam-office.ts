import { asServer } from './db';
import { examShutsAtMs } from '@/lib/msat-session';
import { nodeAt, nodesOf, type Domain, type PathNode } from '@/lib/exam-path';

/** A time field of a stored document, in milliseconds. */
const ms = (field: string) => `(coalesce(data->'${field}'->>'seconds', data->'${field}'->>'_seconds')::float8 * 1000)`;
const flags = `CASE WHEN jsonb_typeof(data->'anomalyFlags') = 'array' THEN data->'anomalyFlags' ELSE '[]' END`;
const EXAMS = `SELECT id, data->>'title' AS title, data->>'code' AS code, data->>'module' AS module, data->>'status' AS status,
  ${ms('scheduledAt')} AS opens, ${ms('expiresAt')} AS closes, ${ms('createdAt')} AS created,
  coalesce((data->>'durationPerStage')::int, 30) AS minutes, coalesce((data->>'breakDuration')::int, 10) AS rest, coalesce((data->>'waitingRoom')::boolean, true) AS "waitingRoom",
  ${ms('activatedAt')} AS activated, data->>'closedBy' = 'system' AS "byItself", coalesce((data->>'totalStages')::int, 3) AS stages
  FROM documents WHERE collection = 'msat_access_code'`;

export interface OfficeExam {
  id: string;
  title: string;
  code: string;
  module: string;
  status: string;
  opens: number | null;
  closes: number | null;
  created: number | null;
  minutes: number;
  rest: number;
  waitingRoom: boolean;
  /** Closed for everyone at this moment, with or without the admin. */
  shuts: number | null;
  /** The server closed it, nobody else did. */
  byItself: boolean;
  joined: number;
  waiting: number;
  working: number;
  resting: number;
  done: number;
  held: number;
  flagged: number;
  mean: number | null;
}
export interface LivePerson {
  id: string;
  examId: string;
  name: string;
  status: 'waiting' | 'in_progress' | 'on_break';
  node: PathNode;
  /** Right answers of the stages already done. */
  scores: number[];
  answered: number | null;
  /** End of the stage, or of the break. */
  endsAt: number | null;
  flags: string[];
  violations: number;
  joinedAt: number | null;
}
export type Stock = Record<PathNode, Record<Domain, number>>;

/** Everything the monitoring page shows, in one trip. The question texts stay out: this is asked again every few seconds. */
export function examOffice() {
  return asServer(async (sql) => {
    const [exams, tallies, people, bank] = [
      await sql<{ activated: number | null; stages: number } & Omit<OfficeExam, 'shuts' | 'joined' | 'waiting' | 'working' | 'resting' | 'done' | 'held' | 'flagged' | 'mean'>>(EXAMS),
      await sql<{ exam: string; joined: string; waiting: string; working: string; resting: string; done: string; held: string; flagged: string; mean: number | null }>(
        `SELECT data->>'examId' AS exam, count(*) AS joined, count(*) FILTER (WHERE data->>'status' = 'waiting') AS waiting, count(*) FILTER (WHERE data->>'status' = 'in_progress') AS working,
          count(*) FILTER (WHERE data->>'status' = 'on_break') AS resting, count(*) FILTER (WHERE data->>'status' = 'completed') AS done,
          count(*) FILTER (WHERE data->>'status' = 'completed' AND coalesce(data->'resultsReleasedAt', 'null') = 'null'::jsonb) AS held,
          count(*) FILTER (WHERE jsonb_array_length(${flags}) > 0 AND coalesce(data->'anomalyReview', 'null') = 'null'::jsonb) AS flagged,
          avg((data->>'finalScore')::float8) FILTER (WHERE data->>'status' = 'completed') AS mean
         FROM documents WHERE collection = 'msat_sessions' AND data->>'status' <> 'cancelled' GROUP BY 1`,
      ),
      await sql<{ id: string; exam: string; name: string | null; status: LivePerson['status']; stage: number | null; path: string[] | null; done: Array<{ totalCorrect: number }> | null; draft: { stage: number; answers?: Record<string, string> } | null; state: Record<string, { endsAtMs?: number }> | null; rest: number | null; flags: string[]; violations: number | null; joined: number | null }>(
        `SELECT id, data->>'examId' AS exam, data->>'studentName' AS name, data->>'status' AS status, (data->>'currentStage')::int AS stage, data->'stagePath' AS path, data->'stageResponses' AS done, data->'draft' AS draft,
          data->'stageState' AS state, ${ms('breakEndsAt')} AS rest, ${flags} AS flags, coalesce((data->>'violations')::int, 0) AS violations, coalesce(${ms('startedAt')}, ${ms('createdAt')}) AS joined
         FROM documents WHERE collection = 'msat_sessions' AND data->>'status' IN ('waiting', 'in_progress', 'on_break') ORDER BY data->>'studentName'`,
      ),
      await sql<{ stage: number; label: string; domain: Domain; n: string }>(
        `SELECT (data->>'stage')::int AS stage, data->>'categoryLabel' AS label, data->>'cognitiveDomain' AS domain, count(*) AS n FROM documents WHERE collection = 'msat_question' AND data->>'status' = 'active' GROUP BY 1, 2, 3`,
      ),
    ];
    const of = new Map(tallies.map((t) => [t.exam, t]));
    const stock = {} as Stock;
    for (const row of bank)
      for (const node of nodesOf({ stage: row.stage, categoryLabel: row.label })) {
        stock[node] ??= { knowing: 0, applying: 0, reasoning: 0 };
        stock[node][row.domain] += Number(row.n);
      }
    return {
      now: Date.now(),
      stock,
      exams: exams
        .map(({ activated, stages, ...e }): OfficeExam => {
          const t = of.get(e.id);
          const n = (v?: string) => Number(v ?? 0);
          return { ...e, byItself: Boolean(e.byItself), shuts: examShutsAtMs({ expiresAt: e.closes, scheduledAt: e.opens, createdAt: e.created, activatedAt: activated, totalStages: stages, durationPerStage: e.minutes, breakDuration: e.rest }), joined: n(t?.joined), waiting: n(t?.waiting), working: n(t?.working), resting: n(t?.resting), done: n(t?.done), held: n(t?.held), flagged: n(t?.flagged), mean: t?.mean ?? null };
        })
        .sort((a, b) => (b.created ?? 0) - (a.created ?? 0)),
      people: people.map((p): LivePerson => {
        const stage = p.status === 'waiting' ? 1 : (p.stage ?? 1);
        return {
          id: p.id,
          examId: p.exam,
          name: p.name ?? 'Peserta',
          status: p.status,
          node: nodeAt(stage, p.path ?? []),
          scores: (p.done ?? []).map((s) => s.totalCorrect),
          answered: p.draft && p.draft.stage === stage ? Object.keys(p.draft.answers ?? {}).length : null,
          endsAt: p.status === 'on_break' ? p.rest : p.status === 'in_progress' ? (p.state?.[String(stage)]?.endsAtMs ?? null) : null,
          flags: p.flags,
          violations: p.violations ?? 0,
          joinedAt: p.joined,
        };
      }),
    };
  });
}
export type Office = Awaited<ReturnType<typeof examOffice>>;

interface StageDone {
  stageNumber: number;
  stageDifficulty: string;
  knowingCorrect: number;
  applyingCorrect: number;
  reasoningCorrect: number;
  totalCorrect: number;
  passed: boolean;
}
interface Judged {
  score: number;
  level: string;
  description: string;
}
export interface ExamResult {
  id: string;
  examId: string;
  studentId: string;
  name: string;
  score: number | null;
  grade: string | null;
  path: string[];
  stages: StageDone[];
  conclusions: { overall: { score: number; predikat: string; description: string }; knowing: Judged; applying: Judged; reasoning: Judged } | null;
  flags: string[];
  reviewed: string | null;
  terminated: boolean;
  startedAt: number | null;
  completedAt: number | null;
  releasedAt: number | null;
  certificate: string | null;
}
/** Every finished attempt with its stages, but without the answers themselves. */
export function examResults(examId: string | null) {
  return asServer(async (sql) => ({
    exams: await sql<{ id: string; title: string; code: string }>(`SELECT id, data->>'title' AS title, data->>'code' AS code FROM documents WHERE collection = 'msat_access_code' ORDER BY ${ms('createdAt')} DESC NULLS LAST`),
    results: await sql<ExamResult>(
      `SELECT d.id, d.data->>'examId' AS "examId", d.data->>'studentId' AS "studentId", coalesce(d.data->>'studentName', 'Peserta') AS name, (d.data->>'finalScore')::float8 AS score, d.data->>'predikat' AS grade,
        coalesce(d.data->'stagePath', '[]') AS path, coalesce((SELECT jsonb_agg(s - 'questions' ORDER BY (s->>'stageNumber')::int) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.data->'stageResponses') = 'array' THEN d.data->'stageResponses' ELSE '[]' END) s), '[]') AS stages,
        d.data->'conclusions' AS conclusions, ${flags.replace(/data->/g, 'd.data->')} AS flags, d.data->'anomalyReview'->>'verdict' AS reviewed, coalesce((d.data->>'terminated')::boolean, false) AS terminated,
        ${ms('startedAt').replace(/data->/g, 'd.data->')} AS "startedAt", ${ms('completedAt').replace(/data->/g, 'd.data->')} AS "completedAt", ${ms('resultsReleasedAt').replace(/data->/g, 'd.data->')} AS "releasedAt", c.data->>'status' AS certificate
       FROM documents d LEFT JOIN LATERAL (SELECT data FROM documents WHERE collection = 'exam_certificates' AND data->>'sessionId' = d.id LIMIT 1) c ON true
       WHERE d.collection = 'msat_sessions' AND d.data->>'status' = 'completed' AND ($1::text IS NULL OR d.data->>'examId' = $1)
       ORDER BY ${ms('completedAt').replace(/data->/g, 'd.data->')} DESC NULLS LAST LIMIT 3000`,
      [examId]
    ),
  }));
}
export type Results = Awaited<ReturnType<typeof examResults>>;
