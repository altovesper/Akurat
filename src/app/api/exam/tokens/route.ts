import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomInt } from 'crypto';
import { adminAuth, adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { JOIN_TOKEN_COST, getPaywallState } from '@/lib/token-paywall';
import { getPaymentSettings } from '@/lib/payment-settings';
import { toMillis } from '@/lib/msat-session';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { rateLimitMessage } from '@/lib/rate-limit';
import {
  ADMIN_EMAIL,
  MAX_OPEN_ORDERS,
  ORDER_RATE_LIMIT,
  QRIS_INFO,
  TOKEN_PACKAGES,
} from '@/lib/payment-config';
import { mailOrder } from '@/lib/order-report';
import { serializeOrder } from '@/lib/token-orders-server';
import {
  expiryFrom,
  findPurchase,
  generateOrderCode,
  isOpen,
  randomUniqueCode,
  totalWithCode,
} from '@/lib/token-orders';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

async function authenticate(req: NextRequest) {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  try {
    return await adminAuth.verifyIdToken(header.slice(7));
  } catch {
    return null;
  }
}

/**
 * GET /api/exam/tokens
 * Balance, payment switches, packages, the participant's orders and their ledger.
 */
export async function GET(req: NextRequest) {
  const decoded = await authenticate(req);
  if (!decoded) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const [userDoc, paywall, payment, ordersSnap, ledgerSnap] = await Promise.all([
      adminDb.collection('exam_users').doc(decoded.uid).get(),
      getPaywallState(),
      getPaymentSettings(),
      adminDb.collection('token_orders').where('userId', '==', decoded.uid).orderBy('createdAt', 'desc').limit(20).get(),
      adminDb.collection('exam_token_ledger').where('userId', '==', decoded.uid).orderBy('createdAt', 'desc').limit(20).get(),
    ]);

    const rawBalance = userDoc.data()?.tokenBalance;
    const nowMs = Date.now();

    return NextResponse.json({
      tokenBalance: typeof rawBalance === 'number' ? rawBalance : 0,
      paywallEnabled: paywall.enabled,
      joinCost: JOIN_TOKEN_COST,
      qrisEnabled: payment.qrisEnabled,
      packages: TOKEN_PACKAGES,
      payee: {
        name: QRIS_INFO.displayName,
        merchantName: QRIS_INFO.merchantName,
        nmid: QRIS_INFO.nmid,
        qrisImage: QRIS_INFO.imagePath,
        adminEmail: ADMIN_EMAIL,
      },
      maxOpenOrders: MAX_OPEN_ORDERS,
      orders: ordersSnap.docs.map((d) => serializeOrder(d.id, d.data() as Data, nowMs)),
      ledger: ledgerSnap.docs.map((d) => {
        const l = d.data() as Data;
        return {
          id: d.id,
          delta: Number(l.delta ?? 0),
          balanceAfter: Number(l.balanceAfter ?? 0),
          type: String(l.type ?? ''),
          reason: String(l.reason ?? ''),
          createdAtMs: toMillis(l.createdAt),
        };
      }),
    });
  } catch (err) {
    console.error('[exam/tokens GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

type CreateOutcome =
  | { kind: 'rejected'; status: number; error: string }
  | { kind: 'created'; id: string; data: Data };

/**
 * POST /api/exam/tokens
 * Body: { packageId } or { quantity }
 * Opens a QRIS order. Price, quantity and the unique amount come from the
 * server; nothing about the amount is read from the request. Tokens are only
 * credited later, when an admin confirms the payment.
 */
export async function POST(req: NextRequest) {
  const decoded = await authenticate(req);
  if (!decoded) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { packageId?: unknown; quantity?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body tidak valid' }, { status: 400 });
  }

  const pkg = findPurchase(body ?? {});
  if (!pkg) return NextResponse.json({ error: 'Pilih 1 sampai 100 token' }, { status: 400 });

  const limit = await consumeRateLimit(`token_order:${decoded.uid}`, ORDER_RATE_LIMIT.limit, ORDER_RATE_LIMIT.windowMs);
  if (!limit.allowed) return NextResponse.json({ error: rateLimitMessage(limit.retryAfterSec) }, { status: 429 });

  try {
    const payment = await getPaymentSettings();
    if (!payment.qrisEnabled) {
      return NextResponse.json({ error: 'Pembayaran sedang ditutup. Hubungi admin untuk menambah token.', code: 'payments-closed' }, { status: 403 });
    }

    const userDoc = await adminDb.collection('exam_users').doc(decoded.uid).get();
    const user = userDoc.exists() ? (userDoc.data() as Data) : null;
    if (!user || user.isActive !== true) {
      return NextResponse.json({ error: 'Akun peserta tidak aktif' }, { status: 403 });
    }

    const outcome = await runTransaction(async (tx): Promise<CreateOutcome> => {
      // One global lock keeps unique amounts unique across everyone's open orders.
      await tx.lock('token_order_create');
      const nowMs = Date.now();

      const openSnap = await adminDb.collection('token_orders').where('status', '==', 'pending').get();
      const open = openSnap.docs
        .map((d) => d.data() as Data)
        .filter((d) => isOpen({ status: 'pending', expiresAtMs: toMillis(d.expiresAt) }, nowMs));

      const mine = open.filter((d) => d.userId === decoded.uid).length;
      if (mine >= MAX_OPEN_ORDERS) {
        return {
          kind: 'rejected',
          status: 409,
          error: `Kamu masih punya ${mine} order yang belum dibayar. Selesaikan atau batalkan dulu sebelum membuat order baru.`,
        };
      }

      const taken = new Set(open.map((d) => Number(d.totalAmount)));
      let uniqueCode = 0;
      for (let i = 0; i < 99; i++) {
        const candidate = randomUniqueCode(randomInt);
        if (!taken.has(totalWithCode(pkg.price, candidate))) { uniqueCode = candidate; break; }
      }
      if (uniqueCode === 0) {
        for (let c = 1; c <= 99; c++) {
          if (!taken.has(totalWithCode(pkg.price, c))) { uniqueCode = c; break; }
        }
      }
      if (uniqueCode === 0) {
        return { kind: 'rejected', status: 503, error: 'Antrean pembayaran sedang penuh. Coba lagi beberapa saat lagi.' };
      }

      let orderCode = '';
      for (let i = 0; i < 5; i++) {
        const candidate = generateOrderCode(new Date(nowMs), () => randomBytes(1)[0]);
        const clash = await adminDb.collection('token_orders').where('orderCode', '==', candidate).limit(1).get();
        if (clash.empty) { orderCode = candidate; break; }
      }
      if (!orderCode) return { kind: 'rejected', status: 503, error: 'Gagal membuat kode order. Coba lagi.' };

      const ref = adminDb.collection('token_orders').doc();
      const data: Data = {
        orderCode,
        userId: decoded.uid,
        userName: (user.displayName as string) ?? '',
        userEmail: String(user.email || decoded.email || '').toLowerCase(),
        method: 'qris_manual',
        packageId: pkg.id,
        quantity: pkg.quantity,
        baseAmount: pkg.price,
        uniqueCode,
        totalAmount: totalWithCode(pkg.price, uniqueCode),
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(expiryFrom(nowMs)),
        reportedAt: null,
        reviewedAt: null,
        reviewedById: null,
        reviewNote: '',
        ledgerId: null,
      };
      await tx.set(ref, data);
      return { kind: 'created', id: ref.id, data };
    });

    if (outcome.kind === 'rejected') return NextResponse.json({ error: outcome.error }, { status: outcome.status });

    // The participant does not wait for the mail server.
    void mailOrder(outcome.id, 'created').then(() => mailOrder(outcome.id, 'buyerCreated'));

    const fresh = await adminDb.collection('token_orders').doc(outcome.id).get();
    return NextResponse.json({ order: serializeOrder(outcome.id, fresh.data() as Data, Date.now()) }, { status: 201 });
  } catch (err) {
    console.error('[exam/tokens POST]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
