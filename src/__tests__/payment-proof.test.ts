// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Doc = Record<string, unknown>;

const state = vi.hoisted(() => ({
  store: new Map<string, Record<string, unknown>>(),
  files: new Map<string, Buffer>(),
  uid: 'user1',
  rateAllowed: true,
  adminNotified: [] as unknown[],
  alerts: [] as string[],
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
  const tx = {
    lock: async () => {},
    get: async (r: { get: () => Promise<unknown> }) => r.get(),
    update: async (r: { update: (d: Doc) => Promise<void> }, d: Doc) => r.update(d),
  };
  return {
    adminDb: { collection: (c: string) => ({ doc: (id: string) => ref(c, id) }) },
    adminAuth: { verifyIdToken: async () => ({ uid: state.uid }) },
    runTransaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  };
});

vi.mock('fs/promises', () => {
  const fns = {
    mkdir: async () => undefined,
    writeFile: async (p: string, b: Buffer) => { state.files.set(p.replace(/\\/g, '/'), b); },
    readFile: async (p: string) => {
      const b = state.files.get(p.replace(/\\/g, '/'));
      if (!b) throw new Error('ENOENT');
      return b;
    },
    unlink: async (p: string) => { state.files.delete(p.replace(/\\/g, '/')); },
  };
  return { ...fns, default: fns };
});

vi.mock('@/lib/rate-limit-server', () => ({
  consumeRateLimit: async () => ({ allowed: state.rateAllowed, retryAfterSec: 30 }),
}));
vi.mock('@/lib/notify', () => ({
  notifyUsers: async () => undefined,
  notifyAdmins: async (draft: unknown) => { state.adminNotified.push(draft); },
}));
vi.mock('@/lib/admin-alert', () => ({ sendAdminAlert: async (a: { subject: string; text: string }) => { state.alerts.push(`${a.subject}\n${a.text}`); return true; }, adminEmailStatus: () => ({ configured: true, to: [], from: '' }) }));

import { GET as getProof, POST as postProof } from '@/app/api/exam/tokens/orders/[id]/proof/route';
import { GET as getInvoice } from '@/app/api/exam/tokens/orders/[id]/route';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

function upload(id: string, bytes: Buffer, type = 'image/png') {
  const form = new FormData();
  form.append('proof', new File([new Uint8Array(bytes)], 'bukti.png', { type }));
  return postProof(
    new NextRequest('http://localhost/api', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: form }),
    { params: { id } },
  );
}

const get = (fn: typeof getProof, id: string) =>
  fn(new NextRequest('http://localhost/api', { headers: { Authorization: 'Bearer t' } }), { params: { id } });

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
  state.files.clear();
  state.uid = 'user1';
  state.rateAllowed = true;
  state.adminNotified.length = 0;
  state.alerts.length = 0;
  state.store.set('users/admin1', { role: 'admin' });
  state.store.set('users/user1', { role: 'student' });
});

describe('POST /api/exam/tokens/orders/[id]/proof', () => {
  it('stores the proof, marks the order reported and tells the admins once', async () => {
    seedOrder('o1');
    const res = await upload('o1', PNG);
    expect(res.status).toBe(200);
    const { order } = await res.json();
    expect(order.hasProof).toBe(true);
    expect(state.store.get('token_orders/o1')?.reportedAt).toBe('TS');
    expect(state.store.get('token_orders/o1')?.proofFile).toBe('o1.png');
    expect(state.files.size).toBe(1);
    expect(state.adminNotified).toHaveLength(1);
    expect(state.alerts).toHaveLength(1);
    expect(state.alerts[0]).toContain('AKR-261220-AAAA');
    expect(state.alerts[0]).not.toContain('ani@x.id');

    await upload('o1', PNG);
    expect(state.adminNotified).toHaveLength(1);
  });

  it('accepts what the file really is, not what the browser claims', async () => {
    seedOrder('o1');
    const res = await upload('o1', Buffer.from('<svg onload=alert(1)></svg>'), 'image/png');
    expect(res.status).toBe(400);
    expect(state.files.size).toBe(0);
    expect(state.store.get('token_orders/o1')?.proofFile).toBeUndefined();
  });

  it('rejects files over 5MB', async () => {
    seedOrder('o1');
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload('o1', big)).status).toBe(400);
  });

  it("does not reveal or touch another participant's order", async () => {
    seedOrder('o1', { userId: 'someone-else' });
    expect((await upload('o1', PNG)).status).toBe(404);
    expect(state.files.size).toBe(0);
  });

  it('refuses an order that is already settled or cancelled', async () => {
    seedOrder('paid1', { status: 'paid' });
    seedOrder('gone1', { status: 'cancelled' });
    expect((await upload('paid1', PNG)).status).toBe(409);
    expect((await upload('gone1', PNG)).status).toBe(409);
  });

  it('rejects path-like ids and is rate limited', async () => {
    expect((await upload('../secret', PNG)).status).toBe(404);
    state.rateAllowed = false;
    seedOrder('o1');
    expect((await upload('o1', PNG)).status).toBe(429);
  });
});

describe('GET /api/exam/tokens/orders/[id]/proof', () => {
  it('serves the proof privately to the owner and to admins only', async () => {
    seedOrder('o1');
    await upload('o1', PNG);

    const own = await get(getProof, 'o1');
    expect(own.status).toBe(200);
    expect(own.headers.get('Cache-Control')).toBe('private, no-store');
    expect(own.headers.get('Content-Type')).toBe('image/png');

    state.uid = 'admin1';
    expect((await get(getProof, 'o1')).status).toBe(200);

    state.uid = 'stranger';
    expect((await get(getProof, 'o1')).status).toBe(404);
  });

  it('is 404 when there is no proof or the id is unsafe', async () => {
    seedOrder('o1');
    expect((await get(getProof, 'o1')).status).toBe(404);
    expect((await get(getProof, '../x')).status).toBe(404);
  });
});

describe('GET /api/exam/tokens/orders/[id] (invoice)', () => {
  it('returns invoice data for a paid order with the balance from its ledger entry', async () => {
    seedOrder('o1', { status: 'paid', reviewedAt: new Date(), ledgerId: 'l1' });
    state.store.set('exam_token_ledger/l1', { balanceAfter: 7 });
    state.store.set('exam_users/user1', { displayName: 'Ani', email: 'ani@x.id', institution: 'UNJ' });

    const res = await get(getInvoice, 'o1');
    expect(res.status).toBe(200);
    const { invoice } = await res.json();
    expect(invoice.invoiceNo).toBe('INV-261220-AAAA');
    expect(invoice.totalAmount).toBe(100012);
    expect(invoice.unitPrice).toBe(20000);
    expect(invoice.balanceAfter).toBe(7);
    expect(invoice.buyer.institution).toBe('UNJ');
  });

  it('is only for the buyer and only after payment is confirmed', async () => {
    seedOrder('open1');
    seedOrder('paid1', { status: 'paid' });
    const open = await get(getInvoice, 'open1');
    expect(open.status).toBe(200);
    const body = await open.json();
    expect(body.invoice).toBeNull();
    expect(body.order.status).toBe('pending');
    expect(body.payee.qrisImage).toBe('/payment/qris.webp');
    state.uid = 'admin1';
    expect((await get(getInvoice, 'paid1')).status).toBe(404);
    state.uid = 'stranger';
    expect((await get(getInvoice, 'paid1')).status).toBe(404);
  });
});
