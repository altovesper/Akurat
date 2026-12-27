import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { toMillis } from '@/lib/msat-session';
import { effectiveStatus, invoiceNumber, type OrderStatus } from '@/lib/token-orders';
import { serializeOrder } from '@/lib/token-orders-server';
import { announceReportedOrder } from '@/lib/order-report';
import { ADMIN_EMAIL, QRIS_INFO, SELLER } from '@/lib/payment-config';

const PAYEE = {
  name: QRIS_INFO.displayName,
  merchantName: QRIS_INFO.merchantName,
  nmid: QRIS_INFO.nmid,
  qrisImage: QRIS_INFO.imagePath,
  adminEmail: ADMIN_EMAIL,
};

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

type Outcome =
  | { kind: 'error'; status: number; error: string }
  | { kind: 'ok'; data: Data; notifyAdmin: boolean };

/**
 * POST /api/exam/tokens/orders/[id]
 * Body: { action: 'cancel' | 'report' }
 * - cancel: the participant drops an unpaid order.
 * - report: the participant says they have paid, which puts the order at the
 *   top of the admin queue. It never credits tokens by itself.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(header.slice(7));
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { action?: unknown };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Request body tidak valid' }, { status: 400 });
  }
  if (body.action !== 'cancel' && body.action !== 'report') {
    return NextResponse.json({ error: 'Tindakan tidak dikenal' }, { status: 400 });
  }
  const action = body.action;

  try {
    const ref = adminDb.collection('token_orders').doc(params.id);

    const outcome = await runTransaction(async (tx): Promise<Outcome> => {
      await tx.lock(`token_order:${params.id}`);
      const snap = await tx.get(ref);
      // A missing order and someone else's order look the same on purpose.
      if (!snap.exists() || snap.data()?.userId !== decoded.uid) {
        return { kind: 'error', status: 404, error: 'Order tidak ditemukan' };
      }
      const order = snap.data() as Data;
      const status = effectiveStatus({ status: order.status as OrderStatus, expiresAtMs: toMillis(order.expiresAt) }, Date.now());

      if (status === 'paid') return { kind: 'error', status: 409, error: 'Order ini sudah dikonfirmasi admin' };
      if (status === 'rejected') return { kind: 'error', status: 409, error: 'Order ini sudah ditolak admin' };
      if (status === 'cancelled') return { kind: 'error', status: 409, error: 'Order ini sudah dibatalkan' };

      if (action === 'cancel') {
        if (status === 'expired') return { kind: 'error', status: 409, error: 'Order ini sudah kedaluwarsa' };
        if (order.reportedAt) {
          return { kind: 'error', status: 409, error: 'Pembayaran sudah dilaporkan. Hubungi admin jika ingin membatalkan.' };
        }
        const next = { ...order, status: 'cancelled', cancelledAt: FieldValue.serverTimestamp() };
        await tx.update(ref, { status: 'cancelled', cancelledAt: FieldValue.serverTimestamp() });
        return { kind: 'ok', data: next, notifyAdmin: false };
      }

      if (status === 'expired') {
        return { kind: 'error', status: 409, error: `Order sudah kedaluwarsa. Jika kamu sudah membayar, kirim bukti pembayaran ke email admin ${ADMIN_EMAIL} dengan menyebut kode order.` };
      }
      if (order.reportedAt) return { kind: 'ok', data: order, notifyAdmin: false };

      await tx.update(ref, { reportedAt: FieldValue.serverTimestamp() });
      return { kind: 'ok', data: { ...order, reportedAt: new Date() }, notifyAdmin: true };
    });

    if (outcome.kind === 'error') return NextResponse.json({ error: outcome.error }, { status: outcome.status });

    if (outcome.notifyAdmin) {
      await announceReportedOrder({
        orderCode: String(outcome.data.orderCode),
        userName: outcome.data.userName,
        userEmail: outcome.data.userEmail,
        totalAmount: outcome.data.totalAmount,
        hasProof: typeof outcome.data.proofFile === 'string' && outcome.data.proofFile.length > 0,
      });
    }

    const fresh = await ref.get();
    return NextResponse.json({ order: serializeOrder(params.id, fresh.data() as Data, Date.now()) });
  } catch (err) {
    console.error('[exam/tokens/orders POST]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

/**
 * GET /api/exam/tokens/orders/[id]
 * One order for its buyer: status for the checkout screen, the payee to pay,
 * and the invoice once an admin has confirmed the payment (null before).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(header.slice(7));
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const snap = await adminDb.collection('token_orders').doc(params.id).get();
    const order = snap.exists() ? (snap.data() as Data) : null;
    if (!order || order.userId !== decoded.uid) {
      return NextResponse.json({ error: 'Order tidak ditemukan' }, { status: 404 });
    }
    const serialized = serializeOrder(params.id, order, Date.now());
    if (order.status !== 'paid') {
      return NextResponse.json({ order: serialized, payee: PAYEE, invoice: null });
    }

    const [buyerSnap, ledgerSnap] = await Promise.all([
      adminDb.collection('exam_users').doc(decoded.uid).get(),
      typeof order.ledgerId === 'string' && order.ledgerId
        ? adminDb.collection('exam_token_ledger').doc(order.ledgerId).get()
        : Promise.resolve(null),
    ]);
    const buyer = buyerSnap.exists() ? (buyerSnap.data() as Data) : {};
    const balanceAfter = ledgerSnap && ledgerSnap.exists() ? Number(ledgerSnap.data()?.balanceAfter) : null;

    const quantity = Number(order.quantity);
    const baseAmount = Number(order.baseAmount);
    const orderCode = String(order.orderCode);

    return NextResponse.json({
      order: serialized,
      payee: PAYEE,
      invoice: {
        invoiceNo: invoiceNumber(orderCode),
        orderCode,
        createdAtMs: toMillis(order.createdAt),
        paidAtMs: toMillis(order.reviewedAt),
        quantity,
        unitPrice: quantity > 0 ? Math.round(baseAmount / quantity) : baseAmount,
        baseAmount,
        uniqueCode: Number(order.uniqueCode),
        totalAmount: Number(order.totalAmount),
        balanceAfter,
        method: 'QRIS',
        buyer: {
          name: String(buyer.displayName ?? order.userName ?? ''),
          email: String(buyer.email ?? order.userEmail ?? ''),
          institution: String(buyer.institution ?? ''),
        },
        seller: { name: SELLER.name, product: SELLER.product, tagline: SELLER.tagline, contact: ADMIN_EMAIL },
        payee: { name: QRIS_INFO.displayName, nmid: QRIS_INFO.nmid },
      },
    });
  } catch (err) {
    console.error('[exam/tokens/orders GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
