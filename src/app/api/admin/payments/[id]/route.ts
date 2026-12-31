import { NextRequest, NextResponse } from 'next/server';
import { adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { verifyAdmin } from '@/lib/auth-helpers';
import { toMillis } from '@/lib/msat-session';
import { effectiveStatus, validateReview, type OrderStatus } from '@/lib/token-orders';
import { mailOrder } from '@/lib/order-report';
import { notifyUsers } from '@/lib/notify';
import { content } from '@/lib/notification-content';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

type Outcome =
  | { kind: 'error'; status: number; error: string }
  | { kind: 'confirmed'; order: Data; balance: number }
  | { kind: 'rejected'; order: Data; note: string };

/**
 * POST /api/admin/payments/[id]
 * Body: { action: 'confirm' | 'reject', note?: string }
 *
 * Confirming credits the tokens, writes the ledger entry and marks the order
 * paid in one transaction under a per-order lock, so a double click or two
 * admins acting together can never credit an order twice.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body: { action?: unknown; note?: unknown };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  try {
    const adminDoc = await adminDb.collection('users').doc(admin.uid).get();
    const actorName = ((adminDoc.data()?.displayName as string) ?? '') || admin.email || '';
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? req.headers.get('x-real-ip') ?? '';
    const orderRef = adminDb.collection('token_orders').doc(params.id);

    const outcome = await runTransaction(async (tx): Promise<Outcome> => {
      await tx.lock(`token_order:${params.id}`);
      const snap = await tx.get(orderRef);
      if (!snap.exists()) return { kind: 'error', status: 404, error: 'Order tidak ditemukan' };
      const order = snap.data() as Data;

      const status = effectiveStatus({ status: order.status as OrderStatus, expiresAtMs: toMillis(order.expiresAt) }, Date.now());
      const check = validateReview(body.action, body.note, status);
      if (check.ok !== true) return { kind: 'error', status: 400, error: (check as { error: string }).error };

      const reviewed = {
        reviewedAt: FieldValue.serverTimestamp(),
        reviewedById: admin.uid,
        reviewedByName: actorName,
        reviewNote: check.note,
      };

      if (check.action === 'reject') {
        await tx.update(orderRef, { status: 'rejected', ...reviewed });
        return { kind: 'rejected', order, note: check.note };
      }

      const userId = String(order.userId);
      await tx.lock(`exam_token_balance:${userId}`);
      const walletRef = adminDb.collection('exam_users').doc(userId);
      const wallet = await tx.get(walletRef);
      if (!wallet.exists()) return { kind: 'error', status: 404, error: 'Akun peserta tidak ditemukan' };

      const raw = wallet.data()?.tokenBalance;
      const quantity = Number(order.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) return { kind: 'error', status: 400, error: 'Jumlah token pada order tidak valid' };
      const balance = (typeof raw === 'number' ? raw : 0) + quantity;

      const ledgerRef = adminDb.collection('exam_token_ledger').doc();
      await tx.update(walletRef, { tokenBalance: balance, updatedAt: FieldValue.serverTimestamp() });
      await tx.set(ledgerRef, {
        userId,
        userName: String(order.userName ?? ''),
        userEmail: String(order.userEmail ?? ''),
        delta: quantity,
        balanceAfter: balance,
        type: 'purchase',
        reason: `Pembelian ${quantity} token via QRIS (order ${String(order.orderCode)})`,
        actorId: admin.uid,
        orderId: params.id,
        createdAt: FieldValue.serverTimestamp(),
      });
      await tx.update(orderRef, { status: 'paid', ledgerId: ledgerRef.id, ...reviewed });
      return { kind: 'confirmed', order, balance };
    });

    if (outcome.kind === 'error') return NextResponse.json({ error: outcome.error }, { status: outcome.status });

    const confirmed = outcome.kind === 'confirmed';
    await adminDb.collection('audit_logs').add({
      actorId: admin.uid,
      actorRole: 'admin',
      action: confirmed ? 'confirm_token_order' : 'reject_token_order',
      targetId: params.id,
      targetType: 'token_order',
      details: {
        orderCode: outcome.order.orderCode,
        userId: outcome.order.userId,
        quantity: outcome.order.quantity,
        totalAmount: outcome.order.totalAmount,
        note: outcome.kind === 'rejected' ? outcome.note : '',
        actorName,
        ip,
      },
      timestamp: new Date(),
    });

    await notifyUsers(
      [String(outcome.order.userId)],
      confirmed
        ? content.orderPaid({ orderCode: String(outcome.order.orderCode), quantity: Number(outcome.order.quantity), balance: outcome.balance })
        : content.orderRejected({ orderCode: String(outcome.order.orderCode), reason: (outcome as { note: string }).note }),
    );

    void mailOrder(params.id, confirmed ? 'buyerPaid' : 'buyerRejected');
    return NextResponse.json({ success: true, status: confirmed ? 'paid' : 'rejected' });
  } catch (err) {
    console.error('[admin/payments POST]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
