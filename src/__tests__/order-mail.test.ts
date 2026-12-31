// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Doc = Record<string, unknown>;
const state = vi.hoisted(() => ({ orders: new Map<string, Record<string, unknown>>(), sent: [] as string[], answers: [] as boolean[], configured: true }));
vi.mock('@/lib/firebase-admin', () => {
  const ref = (id: string) => ({ id, get: async () => ({ id, data: () => state.orders.get(id) }), update: async (d: Doc) => void state.orders.set(id, { ...state.orders.get(id), ...d }) });
  return { adminAuth: { getUser: async (id: string) => (id === 'u1' ? { email: 'akun@x.id' } : Promise.reject(new Error('none'))) }, adminDb: { collection: () => ({ doc: ref, where: () => ({ get: async () => ({ docs: [...state.orders].filter(([, o]) => o.status !== 'cancelled').map(([id, o]) => ({ id, data: () => o })) }) }) }) } };
});
vi.mock('@/lib/notify', () => ({ notifyAdmins: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({
  adminEmailStatus: () => ({ configured: state.configured, to: [], from: '' }),
  sendAdminAlert: async (a: { subject: string }) => (state.sent.push(a.subject), state.answers.shift() ?? true),
  sendBuyerEmail: async (a: { subject: string }, to: string) => (state.sent.push(`${to}: ${a.subject}`), state.answers.shift() ?? true),
}));
import { mailMissedOrders, mailOrder, orderAlert } from '@/lib/order-report';

const order = (more: Doc = {}) => ({ status: 'pending', orderCode: 'AKR-261230-AAAA', userName: 'Ani', userEmail: 'ani@x.id', totalAmount: 100012, quantity: 5, createdAt: Date.now(), ...more });
beforeEach(() => (state.orders.clear(), (state.sent.length = 0), (state.answers.length = 0), (state.configured = true)));

describe('order emails', () => {
  it('mails a new order once', async () => {
    state.orders.set('o1', order());
    expect(await mailOrder('o1', 'created')).toBe(true);
    expect(await mailOrder('o1', 'created')).toBe(true);
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]).toContain('Ani');
  });
  it('tries again when the mail server refuses', async () => {
    state.orders.set('o1', order());
    state.answers.push(false, false, true);
    expect(await mailOrder('o1', 'created', [0, 1, 1])).toBe(true);
    expect(state.sent).toHaveLength(3);
  });
  it('sends what was missed, and leaves old, finished and already mailed orders alone', async () => {
    state.orders.set('new', order());
    state.orders.set('told', order({ reportedAt: Date.now(), mailed: { created: 1 } }));
    state.orders.set('done', order({ mailed: { created: 1, buyerCreated: 1 } }));
    state.orders.set('old', order({ createdAt: Date.now() - 72 * 3_600_000 }));
    state.orders.set('paid', order({ status: 'paid', reviewedAt: Date.now() }));
    expect(await mailMissedOrders()).toBe(4);
    expect(state.sent.filter((s) => s.startsWith('ani@x.id'))).toHaveLength(2);
    expect((state.orders.get('told')?.mailed as Doc).reported).toBeTypeOf('number');
    expect(await mailMissedOrders()).toBe(0);
  });
  it('finds the buyer through the sign-in account when the order holds no email', async () => {
    state.orders.set('o1', order({ userEmail: '', userId: 'u1' }));
    state.orders.set('o2', order({ userEmail: '', userId: 'gone' }));
    expect(await mailOrder('o1', 'buyerCreated')).toBe(true);
    expect(await mailOrder('o2', 'buyerCreated')).toBe(false);
    expect(state.sent).toEqual([expect.stringMatching(/^akun@x\.id: /)]);
  });
  it('waits until the mail account is set', async () => {
    state.configured = false;
    state.orders.set('o1', order());
    expect(await mailMissedOrders()).toBe(0);
    expect(state.sent).toHaveLength(0);
  });
  it('keeps the participant email out and links to the order', () => {
    const a = orderAlert('o1', 'created', order());
    expect(a.text).not.toContain('ani@x.id');
    expect(a.link.url).toMatch(/\/admin\/payments\?order=o1$/);
  });
});
