// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Doc = Record<string, unknown>;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const exam = { totalStages: 3, durationPerStage: 30, breakDuration: 10 };

/* ---------- service behaviour ---------- */

const state = vi.hoisted(() => ({ store: new Map<string, Record<string, unknown>>() }));

vi.mock('@/lib/firebase-admin', () => {
  const key = (c: string, id: string) => `${c}/${id}`;
  let next = 0;
  const ref = (c: string, id: string = `new${next++}`) => ({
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
        .map(([k, d]) => ({ id: k.slice(c.length + 1), ref: ref(c, k.slice(c.length + 1)), exists: () => true, data: () => ({ ...d }) }))
        .filter((d) => filters.every(([f, op, v]) => (op === 'in' ? (v as unknown[]).includes(d.data()[f]) : d.data()[f] === v)));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  });
  const tx = {
    lock: async () => {},
    get: async (r: { get: () => Promise<unknown> }) => r.get(),
    update: async (r: { update: (d: Doc) => Promise<void> }, d: Doc) => r.update(d),
    set: async (r: { update: (d: Doc) => Promise<void> }, d: Doc) => r.update(d),
  };
  return {
    adminDb: { collection: (c: string) => ({ doc: (id?: string) => ref(c, id), add: async (d: Doc) => ref(c).update(d), get: () => query(c, []).get(), where: (f: string, op: string, v: unknown) => query(c, [[f, op, v]]) }) },
    adminAuth: { verifyIdToken: async () => ({ uid: 'u1' }) },
    runTransaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    FieldValue: { serverTimestamp: () => 'TS', delete: () => null },
  };
});

vi.mock('@/lib/notify', () => ({ notifyUsers: vi.fn(async () => {}), notifyAdmins: vi.fn(async () => {}) }));
vi.mock('@/lib/token-paywall', () => ({ refundJoinToken: vi.fn(async () => true) }));

import { closeWhatIsOver } from '@/lib/msat-closing';
import { EXAM_OPEN_LIMIT_MS, examShutsAtMs } from '@/lib/msat-session';
import { refundJoinToken } from '@/lib/token-paywall';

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


const ago = (ms: number) => ({ seconds: (Date.now() - ms) / 1000 });
const doc = (path: string) => state.store.get(path) as Doc;

describe('closing exams nobody closed', () => {
  it('closes at the closing time plus one full attempt, or a week after opening', () => {
    expect(examShutsAtMs({ ...exam, expiresAt: 1000 })).toBe(1000 + 125 * MIN);
    expect(examShutsAtMs({ ...exam, createdAt: 1, scheduledAt: 5000 })).toBe(5000 + EXAM_OPEN_LIMIT_MS);
    expect(examShutsAtMs({ ...exam, createdAt: 1, activatedAt: 9000 })).toBe(9000 + EXAM_OPEN_LIMIT_MS);
    expect(examShutsAtMs(exam)).toBeNull();
  });

  it('leaves an open exam and everyone inside alone', async () => {
    seed({ startedAt: ago(20 * MIN), stageState: stage1(Date.now() - 20 * MIN) });
    state.store.set('msat_access_code/e1', { ...exam, status: 'active', createdAt: ago(DAY) });
    expect(await closeWhatIsOver()).toEqual({ exams: 0, ended: 0, cancelled: 0, scored: 0 });
    expect(session().status).toBe('in_progress');
  });

  it('ends an old exam: running attempts are scored, waiting ones cancelled with their token back', async () => {
    seed({ startedAt: ago(130 * MIN), stageState: stage1(Date.now() - 130 * MIN), draft: { stage: 1, answers: { q0: 'A', q1: 'A', q2: 'B' }, timeSpent: {}, savedAtMs: 1 } });
    state.store.set('msat_access_code/e1', { ...exam, status: 'in_progress', createdAt: ago(8 * DAY) });
    state.store.set('msat_sessions/s2', { studentId: 'u2', examId: 'e1', status: 'waiting' });
    expect(await closeWhatIsOver()).toMatchObject({ exams: 1, ended: 1, cancelled: 1 });
    expect(doc('msat_access_code/e1')).toMatchObject({ status: 'inactive', closedBy: 'system' });
    expect(session()).toMatchObject({ status: 'completed', terminatedReason: 'timeout' });
    expect((session().stageResponses as Doc[])[0].totalCorrect).toBe(2);
    expect(doc('msat_sessions/s2').status).toBe('cancelled');
    expect(refundJoinToken).toHaveBeenCalledWith('s2', 'system');
  });

  it('lets someone who joined at the last minute use the planned time', async () => {
    seed({ startedAt: ago(30 * MIN), stageState: stage1(Date.now() - 30 * MIN) });
    state.store.set('msat_access_code/e1', { ...exam, status: 'active', createdAt: ago(8 * DAY) });
    expect(await closeWhatIsOver()).toMatchObject({ exams: 1, ended: 0 });
    expect(session().status).toBe('in_progress');
  });

  it('scores a finished attempt whose page was closed before the end, once', async () => {
    seed({ status: 'completed', terminated: true, completedAt: ago(5 * MIN), stageResponses: [{ stageNumber: 1, stageDifficulty: 'medium', questions: [], knowingCorrect: 4, applyingCorrect: 3, reasoningCorrect: 2, totalCorrect: 9, passed: true, weightedScore: 9 }] });
    state.store.set('msat_access_code/e1', { ...exam, status: 'active', createdAt: ago(DAY) });
    expect((await closeWhatIsOver()).scored).toBe(1);
    expect(typeof session().finalScore).toBe('number');
    expect((await closeWhatIsOver()).scored).toBe(0);
  });
});
