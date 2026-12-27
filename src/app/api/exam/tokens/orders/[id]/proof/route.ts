import { NextRequest, NextResponse } from 'next/server';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { adminAuth, adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { checkImage } from '@/lib/image-validate';
import { toMillis } from '@/lib/msat-session';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { rateLimitMessage } from '@/lib/rate-limit';
import { effectiveStatus, type OrderStatus } from '@/lib/token-orders';
import { serializeOrder } from '@/lib/token-orders-server';
import { announceReportedOrder } from '@/lib/order-report';
import { PROOF_DIR, PROOF_MAX_BYTES } from '@/lib/payment-config';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

const PROOF_KINDS = ['jpeg', 'png', 'webp'] as const;
const PROOF_EXTENSIONS = ['jpg', 'png', 'webp'];
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const SAFE_FILE = /^[A-Za-z0-9_-]+\.(jpg|png|webp)$/;

function proofDir() {
  return path.join(process.cwd(), 'uploads', PROOF_DIR);
}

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
 * POST /api/exam/tokens/orders/[id]/proof (multipart, field "proof")
 * The owner attaches a screenshot of the transfer. It also counts as
 * "I have paid": the order is marked reported and the admins are told.
 * The file is stored outside the public folder and is only served back to
 * the owner and to admins.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const decoded = await authenticate(req);
  if (!decoded) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!SAFE_ID.test(params.id)) return NextResponse.json({ error: 'Order tidak ditemukan' }, { status: 404 });

  const limit = await consumeRateLimit(`order_proof:${decoded.uid}`, 10, 60 * 60 * 1000);
  if (!limit.allowed) return NextResponse.json({ error: rateLimitMessage(limit.retryAfterSec) }, { status: 429 });

  let file: Blob | null = null;
  try {
    const form = await req.formData();
    const value = form.get('proof');
    // A text field named "proof" is not a file; only blob-like values count.
    file = value !== null && typeof value === 'object' && typeof (value as Blob).arrayBuffer === 'function' ? (value as Blob) : null;
  } catch {
    return NextResponse.json({ error: 'Request tidak valid' }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: 'File bukti pembayaran tidak ditemukan' }, { status: 400 });
  if (file.size > PROOF_MAX_BYTES) return NextResponse.json({ error: 'Ukuran bukti maksimal 5MB' }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const image = checkImage(buffer, [...PROOF_KINDS], 'Bukti pembayaran');
  if (image.ok === false) return NextResponse.json({ error: image.error }, { status: 400 });

  try {
    const ref = adminDb.collection('token_orders').doc(params.id);
    const before = await ref.get();
    // A missing order and someone else's order look the same on purpose.
    if (!before.exists() || before.data()?.userId !== decoded.uid) {
      return NextResponse.json({ error: 'Order tidak ditemukan' }, { status: 404 });
    }
    const check = (order: Data) =>
      effectiveStatus({ status: order.status as OrderStatus, expiresAtMs: toMillis(order.expiresAt) }, Date.now());
    const initial = check(before.data() as Data);
    if (initial !== 'pending' && initial !== 'expired') {
      return NextResponse.json({ error: 'Bukti hanya bisa diunggah untuk order yang belum selesai' }, { status: 409 });
    }

    const fileName = `${params.id}.${image.extension}`;
    await mkdir(proofDir(), { recursive: true });
    await writeFile(path.join(proofDir(), fileName), buffer);
    for (const ext of PROOF_EXTENSIONS) {
      if (ext !== image.extension) await unlink(path.join(proofDir(), `${params.id}.${ext}`)).catch(() => undefined);
    }

    const outcome = await runTransaction(async (tx) => {
      await tx.lock(`token_order:${params.id}`);
      const snap = await tx.get(ref);
      const order = snap.data() as Data;
      const status = check(order);
      if (status !== 'pending' && status !== 'expired') return { conflict: true as const };
      const firstReport = !order.reportedAt;
      await tx.update(ref, {
        proofFile: fileName,
        proofMime: image.mime,
        proofUploadedAt: FieldValue.serverTimestamp(),
        ...(firstReport ? { reportedAt: FieldValue.serverTimestamp() } : {}),
      });
      return { conflict: false as const, firstReport, order };
    });

    if (outcome.conflict) {
      return NextResponse.json({ error: 'Order ini sudah diproses admin' }, { status: 409 });
    }
    if (outcome.firstReport) {
      await announceReportedOrder({
        orderCode: String(outcome.order.orderCode),
        userName: outcome.order.userName,
        userEmail: outcome.order.userEmail,
        totalAmount: outcome.order.totalAmount,
        hasProof: true,
      });
    }

    const fresh = await ref.get();
    return NextResponse.json({ order: serializeOrder(params.id, fresh.data() as Data, Date.now()) });
  } catch (err) {
    console.error('[exam/tokens/orders/proof POST]', err);
    return NextResponse.json({ error: 'Gagal mengunggah bukti pembayaran' }, { status: 500 });
  }
}

/** GET: the owner or an admin views the proof. Never cached, never public. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const decoded = await authenticate(req);
  if (!decoded) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!SAFE_ID.test(params.id)) return NextResponse.json({ error: 'Bukti tidak ditemukan' }, { status: 404 });

  try {
    const snap = await adminDb.collection('token_orders').doc(params.id).get();
    const order = snap.exists() ? (snap.data() as Data) : null;
    if (!order) return NextResponse.json({ error: 'Bukti tidak ditemukan' }, { status: 404 });

    if (order.userId !== decoded.uid) {
      const viewer = await adminDb.collection('users').doc(decoded.uid).get();
      if (viewer.data()?.role !== 'admin') return NextResponse.json({ error: 'Bukti tidak ditemukan' }, { status: 404 });
    }

    const fileName = typeof order.proofFile === 'string' ? order.proofFile : '';
    if (!SAFE_FILE.test(fileName)) return NextResponse.json({ error: 'Bukti tidak ditemukan' }, { status: 404 });

    const bytes = await readFile(path.join(proofDir(), fileName)).catch(() => null);
    if (!bytes) return NextResponse.json({ error: 'Bukti tidak ditemukan' }, { status: 404 });

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': typeof order.proofMime === 'string' ? order.proofMime : 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (err) {
    console.error('[exam/tokens/orders/proof GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
