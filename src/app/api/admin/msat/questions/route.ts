import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { FieldValue } from '@/lib/pg-firestore';
import { newExamQuestion } from '@/server/exam-bank';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/msat/questions — list all MSAT questions
 * POST /api/admin/msat/questions — create a new MSAT question
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
  if (!userDoc.exists() || userDoc.data()?.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const limitParam = parseInt(url.searchParams.get('limit') ?? '200', 10);
  const limit = Math.min(Math.max(limitParam || 200, 1), 5000);

  try {
    let query: FirebaseFirestore.Query = adminDb.collection('msat_question');
    if (status && ['active', 'inactive'].includes(status)) {
      query = query.where('status', '==', status);
    }
    const snap = await query.limit(limit).get();
    const questions = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    return NextResponse.json({ questions, total: questions.length });
  } catch (err) {
    console.error('MSAT questions list error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  try {
    const question = newExamQuestion(body, admin.uid);
    const made = await adminDb.collection('msat_question').add({ ...question, createdAt: FieldValue.serverTimestamp() });
    await adminDb.collection('audit_logs').add({
      actorId: admin.uid,
      actorRole: 'admin',
      action: 'create_msat_question',
      targetId: made.id,
      targetType: 'msat_question',
      details: { module: question.module, topic: question.topic, stage: question.stage, difficulty: question.difficulty, cognitiveDomain: question.cognitiveDomain },
      timestamp: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true, id: made.id }, { status: 201 });
  } catch (err) {
    if (err instanceof Refused) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('MSAT question create error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
