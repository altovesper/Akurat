import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { summarizeAttention } from '@/lib/admin-attention';
import { sweepOverdueSessions } from '@/lib/msat-server';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

// Attempts the participant walked away from are closed here, at most once a minute.
const SWEEP_EVERY_MS = 60_000;
let lastSweepMs = 0;

/**
 * GET /api/admin/attention
 * What the admin should look at now: payments to validate, live exams,
 * unreviewed anomalies and pending verifications. Polled by the admin shell.
 */
export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    if (Date.now() - lastSweepMs > SWEEP_EVERY_MS) {
      lastSweepMs = Date.now();
      await sweepOverdueSessions().catch((err) => console.error('MSAT timeout sweep failed:', err));
    }
    const [orders, msatSessions, msatExams, schoolSessions, verifications] = await Promise.all([
      adminDb.collection('token_orders').where('status', '==', 'pending').limit(1000).get(),
      adminDb.collection('msat_sessions').limit(3000).get(),
      adminDb.collection('msat_access_code').where('status', '==', 'active').limit(500).get(),
      adminDb.collection('exam_sessions').where('status', '==', 'in_progress').limit(1000).get(),
      adminDb.collection('exam_users').where('verificationStatus', '==', 'pending').limit(1000).get(),
    ]);

    const rows = (snap: { docs: Array<{ data: () => unknown }> }) => snap.docs.map((d) => d.data() as Data);
    return NextResponse.json(summarizeAttention({
      orders: rows(orders),
      msatSessions: rows(msatSessions),
      msatExams: rows(msatExams),
      schoolSessions: rows(schoolSessions),
      pendingVerifications: verifications.docs.length,
      nowMs: Date.now(),
    }));
  } catch (err) {
    console.error('[admin/attention GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
