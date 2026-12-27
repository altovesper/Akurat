// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STAGE_START_GRACE_MS,
  isSessionOverdue,
  plannedSessionMs,
  sessionDeadlineMs,
  stageHardDeadlineMs,
  stageStartMs,
} from '@/lib/msat-session';

type Doc = Record<string, unknown>;
const MIN = 60_000;
const exam = { totalStages: 3, durationPerStage: 30, breakDuration: 10 };

describe('timeout rules', () => {
  it('plans three stages and the two breaks between them', () => {
    expect(plannedSessionMs(exam)).toBe(110 * MIN);
    expect(plannedSessionMs(null)).toBe(110 * MIN);
    expect(plannedSessionMs({ totalStages: 2, durationPerStage: 20, breakDuration: 0 })).toBe(40 * MIN);
  });

  it('allows twice the planned length from the first stage start', () => {
    const start = 1_000_000;
    const session = { status: 'in_progress', stageState: { 1: { startedAtMs: start, endsAtMs: start + 30 * MIN, questionIds: [] } } };
    expect(sessionDeadlineMs(session, exam)).toBe(start + 220 * MIN);
    expect(isSessionOverdue(session, exam, start + 220 * MIN)).toBe(false);
    expect(isSessionOverdue(session, exam, start + 220 * MIN + 1)).toBe(true);
    expect(isSessionOverdue({ ...session, status: 'on_break' }, exam, start + 300 * MIN)).toBe(true);
    expect(isSessionOverdue({ ...session, status: 'completed' }, exam, start + 300 * MIN)).toBe(false);
    expect(isSessionOverdue({ ...session, status: 'waiting' }, exam, start + 300 * MIN)).toBe(false);
  });

  it('falls back to startedAt and ignores attempts that never started', () => {
    expect(sessionDeadlineMs({ startedAt: { toMillis: () => 5000 } }, exam)).toBe(5000 + 220 * MIN);
    expect(sessionDeadlineMs({}, exam)).toBeNull();
    expect(isSessionOverdue({ status: 'in_progress' }, exam, Number.MAX_SAFE_INTEGER)).toBe(false);
  });

  it('starts a late-opened stage at the end of the grace period', () => {
    const ready = 10 * MIN;
    expect(stageStartMs(ready + 2 * MIN, ready)).toBe(ready + 2 * MIN);
    expect(stageStartMs(ready + 40 * MIN, ready)).toBe(ready + STAGE_START_GRACE_MS);
    expect(stageStartMs(ready + 40 * MIN, null)).toBe(ready + 40 * MIN);
  });

  it('closes a stage at twice its length', () => {
    expect(stageHardDeadlineMs({ startedAtMs: 0, endsAtMs: 30 * MIN, questionIds: [] })).toBe(60 * MIN);
  });
});

/* ---------- service behaviour ---------- */

const state = vi.hoisted(() => ({ store: new Map<string, Record<string, unknown>>() }));

vi.mock('@/lib/firebase-admin', () => {
  const key = (c: string, id: string) => `${c}/${id}`;
  const ref = (c: string, id: string) => ({
    id,
    get: async () => {
      const data = state.store.get(key(c, id));
      return { id, exists: () => data !== undefined, data: () => (data ? { ...data } : undefined) };
    },
    update: async (d: Doc) => { state.store.set(key(c, id), { ...state.store.get(key(c, id)), ...d }); },
  });
  const query = (c: string, filters: Array<[string, string, unknown]>) => ({
    where: (f: string, op: string, v: unknown) => query(c, [...filters, [f, op, v]]),
    limit: () => query(c, filters),
    get: async () => {
      const docs = [...state.store.entries()]
        .filter(([k]) => k.startsWith(`${c}/`))
        .map(([k, d]) => ({ id: k.slice(c.length + 1), data: () => ({ ...d }) }))
        .filter((d) => filters.every(([f, op, v]) => (op === 'in' ? (v as unknown[]).includes(d.data()[f]) : d.data()[f] === v)));
      return { empty: docs.length === 0, docs };
    },
  });
  const tx = {
    lock: async () => {},
    get: async (r: { get: () => Promise<unknown> }) => r.get(),
    update: async (r: { update: (d: Doc) => Promise<void> }, d: Doc) => r.update(d),
    set: async () => {},
  };
  return {
    adminDb: { collection: (c: string) => ({ doc: (id: string) => ref(c, id), where: (f: string, op: string, v: unknown) => query(c, [[f, op, v]]) }) },
    adminAuth: { verifyIdToken: async () => ({ uid: 'u1' }) },
    runTransaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    FieldValue: { serverTimestamp: () => 'TS' },
  };
});

import { expireIfOverdue, saveDraft, submitStage, sweepOverdueSessions } from '@/lib/msat-server';

const QIDS = Array.from({ length: 12 }, (_, i) => `q${i}`);
const DOMAINS = ['knowing', 'applying', 'reasoning'];

function seed(session: Doc) {
  state.store.set('msat_access_code/e1', { ...exam, status: 'active' });
  QIDS.forEach((id, i) => state.store.set(`msat_question/${id}`, { correctAnswer: 'A', cognitiveDomain: DOMAINS[i % 3] }));
  state.store.set('msat_sessions/s1', {
    studentId: 'u1', examId: 'e1', status: 'in_progress', currentStage: 1, currentStageDifficulty: 'medium',
    stagePath: ['medium'], stageResponses: [], anomalyFlags: [], ...session,
  });
}

const stage1 = (startedAtMs: number) => ({ 1: { questionIds: QIDS, startedAtMs, endsAtMs: startedAtMs + 30 * MIN } });
const session = () => state.store.get('msat_sessions/s1') as Doc;

beforeEach(() => state.store.clear());

describe('timeouts in the session service', () => {
  it('finishes an attempt past twice its planned length, scoring the saved draft', async () => {
    const draft = { stage: 1, answers: { q0: 'A', q1: 'A' }, timeSpent: {}, savedAtMs: 1 };
    seed({ stageState: stage1(Date.now() - 221 * MIN), draft });
    expect(await expireIfOverdue('s1')).toBe('completed');
    const s = session();
    expect(s.status).toBe('completed');
    expect(s.terminatedReason).toBe('timeout');
    expect(s.anomalyFlags).toContain('SESSION_TIMEOUT');
    expect((s.stageResponses as Doc[])[0].totalCorrect).toBe(2);
  });

  it('leaves an attempt inside the limit alone', async () => {
    seed({ stageState: stage1(Date.now() - 100 * MIN) });
    expect(await expireIfOverdue('s1')).toBe('in_progress');
    expect(session().status).toBe('in_progress');
  });

  it('closes attempts stuck on a break or between stages', async () => {
    seed({ status: 'on_break', startedAt: { toMillis: () => Date.now() - 300 * MIN }, stageState: {} });
    expect(await sweepOverdueSessions()).toBe(1);
    expect(session()).toMatchObject({ status: 'completed', terminatedReason: 'timeout' });
  });

  it('ignores answers sent after twice the stage time and scores the draft instead', async () => {
    const draft = { stage: 1, answers: { q0: 'A' }, timeSpent: {}, savedAtMs: 1 };
    seed({ stageState: stage1(Date.now() - 61 * MIN), draft });
    const all = QIDS.map((questionId) => ({ questionId, selectedAnswer: 'A', timeSpentMs: 1000 }));
    const res = await submitStage('s1', 'u1', all);
    expect(res.ok).toBe(true);
    expect((session().stageResponses as Doc[])[0].totalCorrect).toBe(1);
    expect(session().anomalyFlags).toContain('STAGE_TIMEOUT_1');
  });

  it('still takes a late stage within twice its time, flagged as late', async () => {
    seed({ stageState: stage1(Date.now() - 40 * MIN) });
    const all = QIDS.map((questionId) => ({ questionId, selectedAnswer: 'A', timeSpentMs: 1000 }));
    await submitStage('s1', 'u1', all);
    expect((session().stageResponses as Doc[])[0].totalCorrect).toBe(12);
    expect(session().anomalyFlags).toContain('LATE_SUBMIT_STAGE_1');
    expect(session().anomalyFlags).not.toContain('STAGE_TIMEOUT_1');
  });

  it('refuses draft saves after twice the stage time', async () => {
    seed({ stageState: stage1(Date.now() - 61 * MIN) });
    const res = await saveDraft('s1', 'u1', { answers: { q0: 'B' } });
    expect(res).toMatchObject({ ok: false, status: 409 });
  });
});
