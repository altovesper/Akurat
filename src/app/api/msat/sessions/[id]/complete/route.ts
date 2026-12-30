import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { finalizeSession } from '@/lib/msat-finalize';

export const dynamic = 'force-dynamic';

/**
 * POST /api/msat/sessions/[id]/complete
 * Finalize exam: calculate final score, predikat, 4 conclusions.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = params;

  try {
    const sessionDoc = await adminDb.collection('msat_sessions').doc(id).get();
    if (!sessionDoc.exists()) {
      return NextResponse.json({ error: 'Sesi tidak ditemukan' }, { status: 404 });
    }

    const session = sessionDoc.data()!;

    if (session.studentId !== decoded.uid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (session.status !== 'completed') {
      return NextResponse.json({ error: 'Ujian belum selesai' }, { status: 409 });
    }

    const result = await finalizeSession(id, session);
    if (!result) return NextResponse.json({ error: 'Tidak ada jawaban yang tercatat' }, { status: 422 });

    // Results stay private until an admin explicitly releases them.
    if (!session.resultsReleasedAt) {
      return NextResponse.json({
        pendingRelease: true,
        resultsReleased: false,
      }, { status: 202 });
    }

    return NextResponse.json({
      resultsReleased: true,
      ...result,
      stagePath: session.stagePath,
    });

  } catch (err) {
    console.error('MSAT complete error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
