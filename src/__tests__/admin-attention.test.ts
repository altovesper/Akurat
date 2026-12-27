import { describe, expect, it } from 'vitest';
import { summarizeAttention } from '@/lib/admin-attention';

const NOW = Date.UTC(2026, 11, 20, 5, 0, 0);
const later = { toMillis: () => NOW + 60 * 60 * 1000 };
const earlier = { toMillis: () => NOW - 60 * 1000 };
const recent = { toMillis: () => NOW - 20 * 60 * 1000 };
const longAgo = { toMillis: () => NOW - 3 * 24 * 60 * 60 * 1000 };

const base = { orders: [], msatSessions: [], msatExams: [], schoolSessions: [], pendingVerifications: 0, nowMs: NOW };

describe('summarizeAttention', () => {
  it('is empty when nothing is going on', () => {
    const out = summarizeAttention(base);
    expect(out.items).toEqual([]);
    expect(out.badges).toEqual({});
    expect(out.actionCount).toBe(0);
  });

  it('splits reported orders from unpaid ones, counting reported expired orders too', () => {
    const out = summarizeAttention({
      ...base,
      orders: [
        { status: 'pending', expiresAt: later, reportedAt: 'x' },
        { status: 'pending', expiresAt: earlier, reportedAt: 'x' },
        { status: 'pending', expiresAt: later },
        { status: 'pending', expiresAt: earlier },
      ],
    });
    const byKey = Object.fromEntries(out.items.map((i) => [i.key, i.count]));
    expect(byKey).toEqual({ payments: 2, unpaid: 1 });
    // Unpaid orders are information only: no badge, no action count.
    expect(out.badges['/admin/payments']).toEqual({ count: 2, tone: 'urgent' });
    expect(out.actionCount).toBe(2);
  });

  it('counts only recent live sessions and unreviewed anomalies', () => {
    const out = summarizeAttention({
      ...base,
      msatSessions: [
        { status: 'waiting', createdAt: recent },
        { status: 'in_progress', startedAt: recent, anomalyFlags: ['tab'] },
        { status: 'on_break', startedAt: recent, anomalyFlags: ['tab'], anomalyReview: { decision: 'ok' } },
        { status: 'in_progress', startedAt: longAgo },
        { status: 'waiting' },
        { status: 'cancelled', anomalyFlags: ['tab'] },
        { status: 'completed', anomalyFlags: [] },
      ],
      msatExams: [{ status: 'active' }, { status: 'closed' }],
      schoolSessions: [
        { status: 'in_progress', startedAt: recent, durationMinutes: 60 },
        { status: 'in_progress', startedAt: longAgo, durationMinutes: 60 },
        { status: 'in_progress' },
        { status: 'completed', startedAt: recent },
      ],
      pendingVerifications: 3,
    });
    const byKey = Object.fromEntries(out.items.map((i) => [i.key, i.count]));
    expect(byKey).toEqual({ anomalies: 1, verifications: 3, 'msat-live': 3, 'school-live': 1 });
    expect(out.badges['/admin/msat']).toEqual({ count: 3, tone: 'live' });
    expect(out.badges['/admin/ujian']).toEqual({ count: 1, tone: 'live' });
    expect(out.actionCount).toBe(4);
    expect(out.items.find((i) => i.key === 'msat-live')?.detail).toContain('1 ujian MSAT aktif');
  });
});
