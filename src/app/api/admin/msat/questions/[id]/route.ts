import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { examQuestion } from '@/server/exam-bank';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/admin/msat/questions/[id] — update a question
 * DELETE /api/admin/msat/questions/[id] — delete a question
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const { id } = params;

  try {
    const docRef = adminDb.collection('msat_question').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists()) {
      return NextResponse.json({ error: 'Soal tidak ditemukan' }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if ('status' in body) {
      if (body.status !== 'active' && body.status !== 'inactive') return NextResponse.json({ error: 'Statusnya tidak dikenal.' }, { status: 400 });
      updates.status = body.status;
    }
    // Anything but the status is checked as a whole question. A new difficulty brings its own tier, label and weight.
    if (Object.keys(body).some((key) => key !== 'status')) {
      const old = docSnap.data() as Record<string, unknown>;
      const fresh = body.difficulty ? { tierPath: '', categoryLabel: '', stageWeight: 0 } : {};
      Object.assign(updates, examQuestion({ ...old, ...fresh, ...body }));
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'Tidak ada data yang diubah' }, { status: 400 });
    }

    await docRef.update(updates);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Refused) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('MSAT question update error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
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

  const { id } = params;

  try {
    const docRef = adminDb.collection('msat_question').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists()) {
      return NextResponse.json({ error: 'Soal tidak ditemukan' }, { status: 404 });
    }

    const exams = await adminDb.collection('msat_access_code').get();
    const usedBy = exams.docs.find((exam) => {
      const byBranch = (exam.data().stageQuestionIds ?? {}) as Record<string, string[]>;
      return Object.values(byBranch).some((ids) => Array.isArray(ids) && ids.includes(id));
    });
    if (usedBy) {
      return NextResponse.json(
        {
          error: `Soal ini dipakai ujian "${(usedBy.data().title as string) ?? usedBy.id}". Ubah statusnya jadi nonaktif agar hasil ujian tetap utuh.`,
        },
        { status: 409 }
      );
    }

    await docRef.delete();

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('MSAT question delete error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
