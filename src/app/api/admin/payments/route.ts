import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { serializeOrder } from '@/lib/token-orders-server';
import { getPaymentSettings } from '@/lib/payment-settings';
import { ADMIN_EMAIL, QRIS_INFO } from '@/lib/payment-config';
import { adminEmailStatus } from '@/lib/admin-alert';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

type Data = Record<string, unknown>;

/**
 * GET /api/admin/payments
 * The 300 latest orders with the participant's details, the queue counters and
 * the state of the QRIS switch.
 */
export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const [snap, settings] = await Promise.all([
      adminDb.collection('token_orders').orderBy('createdAt', 'desc').limit(300).get(),
      getPaymentSettings(),
    ]);
    const nowMs = Date.now();

    const orders = snap.docs.map((d) => {
      const data = d.data() as Data;
      return {
        ...serializeOrder(d.id, data, nowMs),
        userId: String(data.userId ?? ''),
        userName: String(data.userName ?? ''),
        userEmail: String(data.userEmail ?? ''),
        reviewedByName: String(data.reviewedByName ?? ''),
        reviewNote: String(data.reviewNote ?? ''),
        mailed: (data.mailed as { created?: number; reported?: number } | undefined) ?? null,
      };
    });

    const since = nowMs - 30 * DAY_MS;
    let paidAmount = 0;
    let paidTokens = 0;
    for (const o of orders) {
      if (o.status === 'paid' && (o.reviewedAtMs ?? 0) >= since) {
        paidAmount += o.baseAmount;
        paidTokens += o.quantity;
      }
    }

    return NextResponse.json({
      orders,
      summary: {
        awaitingReview: orders.filter((o) => o.status === 'pending' && o.reportedAtMs).length,
        unpaid: orders.filter((o) => o.status === 'pending' && !o.reportedAtMs).length,
        paidAmount30d: paidAmount,
        paidTokens30d: paidTokens,
      },
      settings,
      payee: { name: QRIS_INFO.displayName, nmid: QRIS_INFO.nmid, email: ADMIN_EMAIL },
      alertEmail: adminEmailStatus(),
    });
  } catch (err) {
    console.error('[admin/payments GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
