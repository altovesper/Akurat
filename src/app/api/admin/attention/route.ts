import { identityCheck } from '@/lib/exam-identity';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { summarizeAttention } from '@/lib/admin-attention';
import { closeWhatIsOverSometimes } from '@/lib/msat-closing';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;

/**
 * GET /api/admin/attention
 * What the admin should look at now: payments to validate, live exams,
 * unreviewed anomalies and pending verifications. Polled by the admin shell.
 */
export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    // Attempts the participant walked away from and exams nobody closed.
    await closeWhatIsOverSometimes();
    const [orders, msatSessions, msatExams, schoolSessions, verifications] = await Promise.all([
      adminDb.collection('token_orders').where('status', '==', 'pending').limit(1000).get(),
      adminDb.collection('msat_sessions').limit(3000).get(),
      adminDb.collection('msat_access_code').where('status', '==', 'active').limit(500).get(),
      adminDb.collection('exam_sessions').where('status', '==', 'in_progress').limit(1000).get(),
      adminDb.collection('exam_users').where('verificationStatus', 'in', ['pending', 'unverified']).limit(5000).get(),
    ]);

    const rows = (snap: { docs: Array<{ data: () => unknown }> }) => snap.docs.map((d) => d.data() as Data);
    return NextResponse.json(
      summarizeAttention({
        orders: rows(orders),
        msatSessions: rows(msatSessions),
        msatExams: rows(msatExams),
        schoolSessions: rows(schoolSessions),
        pendingVerifications: rows(verifications).filter((p) => identityCheck(p) === 'pending').length,
        nowMs: Date.now(),
      })
    );
  } catch (err) {
    console.error('[admin/attention GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
