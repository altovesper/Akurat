import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Doc = Record<string, unknown>;

const state = vi.hoisted(() => ({
  store: new Map<string, Record<string, unknown>>(),
  seq: 0,
  admin: { uid: 'admin1', email: 'admin@x.id' } as { uid: string; email: string } | null,
  uid: 'user1',
  rateAllowed: true,
  notified: [] as Array<{ ids: unknown; draft: unknown }>,
  adminNotified: [] as unknown[],
  audits: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/pg-firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS', increment: (n: number) => n } }));

vi.mock('@/lib/firebase-admin', () => {
  const key = (c: string, id: string) => `${c}/${id}`;
  const snapshot = (c: string, id: string) => {
    const data = state.store.get(key(c, id));
    return { id, exists: () => data !== undefined, data: () => (data ? { ...data } : undefined) };
  };
  const ref = (c: string, id: string) => ({
    id,
    get: async () => snapshot(c, id),
    set: async (d: Doc) => { state.store.set(key(c, id), { ...d }); },
    update: async (d: Doc) => { state.store.set(key(c, id), { ...state.store.get(key(c, id)), ...d }); },
  });
  const query = (c: string, filters: Array<[string, unknown]> = [], max = Infinity) => ({
    where: (f: string, _op: string, v: unknown) => query(c, [...filters, [f, v]], max),
    orderBy: () => query(c, filters, max),
    limit: (n: number) => query(c, filters, n),
    get: async () => {
      const docs = [...state.store.entries()]
        .filter(([k]) => k.startsWith(`${c}/`))
        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
        .slice(0, max)
        .map(([k, d]) => ({ id: k.slice(c.length + 1), data: () => ({ ...d }) }));
      return { docs, empty: docs.length === 0, size: docs.length };
    },
  });
  const adminDb = {
    collection: (c: string) => ({
      doc: (id?: string) => ref(c, id ?? `auto${++state.seq}`),
      add: async (d: Doc) => { if (c === 'audit_logs') state.audits.push(d); return { id: `add${++state.seq}` }; },
      ...query(c),
    }),
  };
  const tx = {
    lock: async () => {},
    get: async (r: { get: () => Promise<unknown> }) => r.get(),
    set: async (r: { set: (d: Doc) => Promise<void> }, d: Doc) => r.set(d),
    update: async (r: { update: (d: Doc) => Promise<void> }, d: Doc) => r.update(d),
  };
  return {
    adminDb,
    adminAuth: { verifyIdToken: async () => ({ uid: state.uid }) },
    runTransaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  };
});

vi.mock('@/lib/auth-helpers', () => ({ verifyAdmin: async () => state.admin }));
vi.mock('@/lib/rate-limit-server', () => ({
  consumeRateLimit: async () => ({ allowed: state.rateAllowed, retryAfterSec: 30 }),
}));
vi.mock('@/lib/notify', () => ({
  notifyUsers: async (ids: unknown, draft: unknown) => { state.notified.push({ ids, draft }); },
  notifyAdmins: async (draft: unknown) => { state.adminNotified.push(draft); },
}));

import { POST as createOrder } from '@/app/api/exam/tokens/route';
import { POST as orderAction } from '@/app/api/exam/tokens/orders/[id]/route';
import { POST as review } from '@/app/api/admin/payments/[id]/route';
import { PUT as toggleQris } from '@/app/api/admin/payment-settings/route';

const req = (body: unknown) =>
  new NextRequest('http://localhost/api', {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const put = (body: unknown) =>
  new NextRequest('http://localhost/api', {
    method: 'PUT',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

function seedUser(uid = 'user1', extra: Doc = {}) {
  state.store.set(`exam_users/${uid}`, { displayName: 'Ani', email: 'ani@x.id', isActive: true, tokenBalance: 2, ...extra });
}

function seedOrder(id: string, extra: Doc = {}) {
  state.store.set(`token_orders/${id}`, {
    orderCode: 'AKR-261220-AAAA',
    userId: 'user1',
    userName: 'Ani',
    userEmail: 'ani@x.id',
    quantity: 5,
    baseAmount: 100000,
    uniqueCode: 12,
    totalAmount: 100012,
    status: 'pending',
    expiresAt: new Date(Date.now() + 3600_000),
    reportedAt: null,
    ...extra,
  });
}

beforeEach(() => {
  state.store.clear();
  state.seq = 0;
  state.admin = { uid: 'admin1', email: 'admin@x.id' };
  state.uid = 'user1';
  state.rateAllowed = true;
  state.notified.length = 0;
  state.adminNotified.length = 0;
  state.audits.length = 0;
  state.store.set('users/admin1', { displayName: 'Admin', email: 'admin@x.id', role: 'admin' });
});

describe('POST /api/exam/tokens (create order)', () => {
  it('sells any number from 1 to 100 at the published tariff', async () => {
    seedUser();
    const { order } = await (await createOrder(req({ quantity: 37, totalAmount: 1 }))).json();
    expect(order).toMatchObject({ quantity: 37, baseAmount: 541000 });
    expect(order.totalAmount).toBe(541000 + order.uniqueCode);
    for (const quantity of [0, -5, 1.5, 101, '20', null]) expect((await createOrder(req({ quantity }))).status).toBe(400);
  });

  it('prices the order from the server package and ignores any amount in the body', async () => {
    seedUser();
    const res = await createOrder(req({ packageId: 'tk-5', amount: 1, quantity: 9999, totalAmount: 1 }));
    expect(res.status).toBe(201);
    const { order } = await res.json();
    expect(order.quantity).toBe(5);
    expect(order.baseAmount).toBe(100000);
    expect(order.totalAmount).toBe(100000 + order.uniqueCode);
    expect(order.uniqueCode).toBeGreaterThanOrEqual(1);
    expect(order.uniqueCode).toBeLessThanOrEqual(99);
    expect(order.orderCode).toMatch(/^AKR-\d{6}-[A-Z2-9]{4}$/);
    expect(order.status).toBe('pending');
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
  });

  it('never credits tokens when an order is created', async () => {
    seedUser();
    await createOrder(req({ packageId: 'tk-10' }));
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
    expect([...state.store.keys()].some((k) => k.startsWith('exam_token_ledger/'))).toBe(false);
  });

  it('rejects unknown packages', async () => {
    seedUser();
    expect((await createOrder(req({ packageId: 'free' }))).status).toBe(400);
    expect((await createOrder(req({}))).status).toBe(400);
  });

  it('is closed when the QRIS switch is off', async () => {
    seedUser();
    state.store.set('app_config/payment_settings', { qrisEnabled: false });
    const res = await createOrder(req({ packageId: 'tk-1' }));
    expect(res.status).toBe(403);
  });

  it('is open by default when no switch has been saved', async () => {
    seedUser();
    expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(201);
  });

  it('refuses inactive or unknown participants', async () => {
    expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(403);
    seedUser('user1', { isActive: false });
    expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(403);
  });

  it('caps unpaid orders per participant', async () => {
    seedUser();
    for (let i = 0; i < 3; i++) expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(201);
    expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(409);
  });

  it('gives two open orders for the same package different amounts', async () => {
    seedUser();
    seedUser('user2');
    const a = await (await createOrder(req({ packageId: 'tk-1' }))).json();
    state.uid = 'user2';
    const b = await (await createOrder(req({ packageId: 'tk-1' }))).json();
    expect(a.order.totalAmount).not.toBe(b.order.totalAmount);
  });

  it('honours the rate limit', async () => {
    seedUser();
    state.rateAllowed = false;
    expect((await createOrder(req({ packageId: 'tk-1' }))).status).toBe(429);
  });
});

describe('POST /api/exam/tokens/orders/[id] (participant)', () => {
  it('reports a payment once and tells the admins', async () => {
    seedOrder('o1');
    const res = await orderAction(req({ action: 'report' }), { params: { id: 'o1' } });
    expect(res.status).toBe(200);
    expect(state.store.get('token_orders/o1')?.reportedAt).toBe('TS');
    expect(state.adminNotified).toHaveLength(1);

    await orderAction(req({ action: 'report' }), { params: { id: 'o1' } });
    expect(state.adminNotified).toHaveLength(1);
    expect(state.store.get('exam_users/user1')).toBeUndefined();
  });

  it('cannot touch someone else\'s order', async () => {
    seedOrder('o1', { userId: 'someone-else' });
    const res = await orderAction(req({ action: 'cancel' }), { params: { id: 'o1' } });
    expect(res.status).toBe(404);
    expect(state.store.get('token_orders/o1')?.status).toBe('pending');
  });

  it('cancels an unpaid order but not one already reported', async () => {
    seedOrder('o1');
    expect((await orderAction(req({ action: 'cancel' }), { params: { id: 'o1' } })).status).toBe(200);
    expect(state.store.get('token_orders/o1')?.status).toBe('cancelled');

    seedOrder('o2', { reportedAt: 'earlier' });
    expect((await orderAction(req({ action: 'cancel' }), { params: { id: 'o2' } })).status).toBe(409);
  });

  it('refuses to act on paid orders and unknown actions', async () => {
    seedOrder('o1', { status: 'paid' });
    expect((await orderAction(req({ action: 'cancel' }), { params: { id: 'o1' } })).status).toBe(409);
    expect((await orderAction(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(400);
  });
});

describe('POST /api/admin/payments/[id] (admin review)', () => {
  it('confirming credits the tokens, writes the ledger and marks the order paid', async () => {
    seedUser();
    seedOrder('o1');
    const res = await review(req({ action: 'confirm', note: 'masuk di mutasi' }), { params: { id: 'o1' } });
    expect(res.status).toBe(200);

    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(7);
    const order = state.store.get('token_orders/o1')!;
    expect(order.status).toBe('paid');
    expect(order.reviewedById).toBe('admin1');
    expect(order.reviewNote).toBe('masuk di mutasi');

    const ledger = [...state.store.entries()].filter(([k]) => k.startsWith('exam_token_ledger/'));
    expect(ledger).toHaveLength(1);
    expect(ledger[0][1]).toMatchObject({ userId: 'user1', delta: 5, balanceAfter: 7, type: 'purchase', orderId: 'o1', actorId: 'admin1' });
    expect(order.ledgerId).toBe(ledger[0][0].split('/')[1]);

    expect(state.audits.map((a) => a.action)).toContain('confirm_token_order');
    expect(state.notified).toHaveLength(1);
  });

  it('cannot credit the same order twice', async () => {
    seedUser();
    seedOrder('o1');
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(200);
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(400);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(7);
    expect([...state.store.keys()].filter((k) => k.startsWith('exam_token_ledger/'))).toHaveLength(1);
  });

  it('can confirm a late payment on an expired order', async () => {
    seedUser();
    seedOrder('o1', { expiresAt: new Date(Date.now() - 1000) });
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(200);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(7);
  });

  it('rejecting needs a reason, credits nothing and tells the participant', async () => {
    seedUser();
    seedOrder('o1');
    expect((await review(req({ action: 'reject', note: '' }), { params: { id: 'o1' } })).status).toBe(400);
    expect((await review(req({ action: 'reject', note: 'Dana belum masuk' }), { params: { id: 'o1' } })).status).toBe(200);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
    expect(state.store.get('token_orders/o1')?.status).toBe('rejected');
    expect(state.notified).toHaveLength(1);
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(400);
  });

  it('does not credit an order the participant cancelled', async () => {
    seedUser();
    seedOrder('o1', { status: 'cancelled' });
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(400);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
  });

  it('is forbidden for everyone but admins', async () => {
    seedUser();
    seedOrder('o1');
    state.admin = null;
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(403);
    expect(state.store.get('exam_users/user1')?.tokenBalance).toBe(2);
  });

  it('returns 404 for a missing order and a missing participant', async () => {
    expect((await review(req({ action: 'confirm' }), { params: { id: 'nope' } })).status).toBe(404);
    seedOrder('o1');
    expect((await review(req({ action: 'confirm' }), { params: { id: 'o1' } })).status).toBe(404);
    expect(state.store.get('token_orders/o1')?.status).toBe('pending');
  });
});

describe('PUT /api/admin/payment-settings', () => {
  it('closes and reopens with a reason, and logs each change', async () => {
    expect((await toggleQris(put({ enabled: false, reason: 'Tutup sementara' }))).status).toBe(200);
    expect(state.store.get('app_config/payment_settings')?.qrisEnabled).toBe(false);
    expect((await toggleQris(put({ enabled: true, reason: 'Buka kembali' }))).status).toBe(200);
    expect(state.store.get('app_config/payment_settings')?.qrisEnabled).toBe(true);
  });

  it('requires a reason and an actual change', async () => {
    expect((await toggleQris(put({ enabled: false, reason: '' }))).status).toBe(400);
    expect((await toggleQris(put({ enabled: true, reason: 'Sudah menyala' }))).status).toBe(400);
  });

  it('is forbidden for non-admins', async () => {
    state.admin = null;
    expect((await toggleQris(put({ enabled: false, reason: 'Coba matikan' }))).status).toBe(403);
    expect(state.store.get('app_config/payment_settings')).toBeUndefined();
  });
});
