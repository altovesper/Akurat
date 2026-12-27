// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Doc = Record<string, unknown>;

const state = vi.hoisted(() => ({
  store: new Map<string, Record<string, unknown>>(),
  paywall: true,
  writes: 0,
}));

vi.mock('@/lib/pg-firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS', increment: (n: number) => n } }));

vi.mock('@/lib/firebase-admin', () => {
  let seq = 0;
  const key = (c: string, id: string) => `${c}/${id}`;
  const ref = (c: string, id: string) => ({
    id,
    get: async () => {
      const data = state.store.get(key(c, id));
      return { id, exists: () => data !== undefined, data: () => (data ? { ...data } : undefined) };
    },
  });
  const query = (c: string, filters: Array<[string, string, unknown]>) => ({
    where: (f: string, op: string, v: unknown) => query(c, [...filters, [f, op, v]]),
    limit: () => query(c, filters),
    get: async () => {
      const docs = [...state.store.entries()]
        .filter(([k]) => k.startsWith(`${c}/`))
        .map(([k, d]) => ({ id: k.slice(c.length + 1), data: () => ({ ...d }) }))
        .filter((d) => filters.every(([f, op, v]) => {
          const value = d.data()[f];
          return op === 'in' ? (v as unknown[]).includes(value) : value === v;
        }));
      return { empty: docs.length === 0, docs };
    },
  });
  const write = async (r: { id: string }, d: Doc, c?: string) => {
    state.writes++;
    if (c) state.store.set(key(c, r.id), { ...state.store.get(key(c, r.id)), ...d });
  };
  const tx = {
    lock: async () => {},
    get: async (r: { get: () => Promise<unknown> }) => r.get(),
    set: async (r: { id: string }, d: Doc) => write(r, d),
    update: async (r: { id: string }, d: Doc) => write(r, d),
  };
  return {
    adminDb: {
      collection: (c: string) => ({
        doc: (id?: string) => ref(c, id ?? `auto${++seq}`),
        where: (f: string, op: string, v: unknown) => query(c, [[f, op, v]]),
        add: async () => { state.writes++; },
      }),
    },
    adminAuth: { verifyIdToken: async () => ({ uid: 'user1' }) },
    runTransaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  };
});

vi.mock('@/lib/rate-limit-server', () => ({ consumeRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/msat-server', () => ({ advanceBreakIfDue: async () => null }));
vi.mock('@/lib/token-paywall', () => ({
  JOIN_TOKEN_COST: 1,
  canJoinWithBalance: (b: number) => b >= 1,
  getPaywallState: async () => ({ enabled: state.paywall }),
}));

import { POST } from '@/app/api/msat/join/route';

const join = (body: Doc) =>
  POST(new NextRequest('http://localhost/api/msat/join', {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  state.store.clear();
  state.paywall = true;
  state.writes = 0;
  state.store.set('msat_access_code/exam1', {
    code: 'ABCD-1234', status: 'active', title: 'Kimia Dasar', totalStages: 3, questionsPerStage: 10,
    durationPerStage: 30, breakDuration: 10, waitingRoom: true, currentUses: 0, maxUses: 0,
  });
  state.store.set('exam_users/user1', { isActive: true, displayName: 'Ani', email: 'ani@x.id', tokenBalance: 2 });
});

describe('POST /api/msat/join preview', () => {
  it('reports the cost and balance without creating a session or spending a token', async () => {
    const res = await join({ code: 'abcd-1234', preview: true });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ preview: true, cost: 1, balance: 2, startsNow: false });
    expect(body.exam).toMatchObject({ id: 'exam1', title: 'Kimia Dasar', totalStages: 3 });
    expect(state.writes).toBe(0);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
  });

  it('refuses early when the balance is too low', async () => {
    state.store.set('exam_users/user1', { isActive: true, displayName: 'Ani', tokenBalance: 0 });
    const res = await join({ code: 'ABCD-1234', preview: true });
    expect(res.status).toBe(402);
    expect(state.writes).toBe(0);
  });

  it('shows a free exam when the paywall is off', async () => {
    state.paywall = false;
    const body = await (await join({ code: 'ABCD-1234', preview: true })).json();
    expect(body).toMatchObject({ preview: true, cost: 0, balance: null });
  });

  it('still joins and charges on the real request', async () => {
    const res = await join({ code: 'ABCD-1234' });
    expect(res.status).toBe(201);
    expect(state.writes).toBeGreaterThan(0);
  });
});
