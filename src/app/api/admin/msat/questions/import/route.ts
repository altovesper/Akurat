import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth-helpers';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { newExamQuestion } from '@/server/exam-bank';
import type { Input } from '@/server/input';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

const MOST = 100;

/** Adds the questions of a file, all of them or none. */
export async function POST(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const items = ((await req.json().catch(() => null)) as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.length) return NextResponse.json({ error: 'Berkasnya tidak berisi soal.' }, { status: 400 });
  if (items.length > MOST) return NextResponse.json({ error: `Paling banyak ${MOST} soal sekali kirim.` }, { status: 400 });
  try {
    const questions = items.map((item, i) => {
      try {
        return newExamQuestion((item ?? {}) as Input, admin.uid);
      } catch (error) {
        throw error instanceof Refused ? new Refused(`Soal nomor ${i + 1}: ${error.message}`) : error;
      }
    });
    const batch = adminDb.batch();
    const bank = adminDb.collection('msat_question');
    for (const question of questions) batch.set(bank.doc(), { ...question, createdAt: FieldValue.serverTimestamp() });
    batch.set(adminDb.collection('audit_logs').doc(), {
      actorId: admin.uid,
      actorRole: 'admin',
      action: 'import_msat_questions',
      targetId: '',
      targetType: 'msat_question',
      details: { count: questions.length },
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ added: questions.length }, { status: 201 });
  } catch (err) {
    if (err instanceof Refused) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('MSAT question import error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
