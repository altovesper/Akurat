import { adminDb, FieldValue } from '@/lib/firebase-admin';
import { cancelSessionByAdmin, endSession, sweepOverdueSessions } from '@/lib/msat-server';
import { finalizeSession } from '@/lib/msat-finalize';
import { EXAM_CLOSE_GRACE_MS, examShutsAtMs, plannedSessionMs, toMillis } from '@/lib/msat-session';
import { content } from '@/lib/notification-content';
import { notifyUsers } from '@/lib/notify';
import { refundJoinToken } from '@/lib/token-paywall';

type Data = Record<string, unknown>;
const SYSTEM = 'system';
/** The participant's own page writes the score first; the server steps in after this. */
const SCORE_AFTER_MS = 2 * 60_000;

export interface Closed {
  exams: number;
  ended: number;
  cancelled: number;
  scored: number;
}

/**
 * Closes what nobody closed: attempts past their limit, exams past theirs
 * with everyone still inside, and finished attempts without a score. Saved
 * answers are always scored; whoever only waited gets the token back.
 */
export async function closeWhatIsOver(now = Date.now()): Promise<Closed> {
  const done: Closed = { exams: 0, ended: await sweepOverdueSessions(), cancelled: 0, scored: 0 };

  const [exams, running] = await Promise.all([adminDb.collection('msat_access_code').get(), adminDb.collection('msat_sessions').where('status', 'in', ['waiting', 'in_progress', 'on_break']).get()]);
  const over = new Set<string>();
  const known = new Map<string, Data>();
  for (const doc of exams.docs) {
    const exam = doc.data() as Data;
    known.set(doc.id, exam);
    const shuts = examShutsAtMs(exam);
    const open = exam.status === 'active' || exam.status === 'in_progress';
    if (shuts !== null && now > shuts) over.add(doc.id);
    if (!open || !over.has(doc.id)) continue;
    await doc.ref.update({ status: 'inactive', closedBy: SYSTEM, closedAt: FieldValue.serverTimestamp() });
    done.exams++;
    await adminDb.collection('audit_logs').add({
      actorId: SYSTEM,
      actorRole: SYSTEM,
      action: 'msat_exam_auto_close',
      targetId: doc.id,
      targetType: 'msat_access_code',
      details: { title: exam.title ?? null, inside: running.docs.filter((s) => (s.data() as Data).examId === doc.id).length },
      timestamp: new Date(now),
    });
  }

  for (const doc of running.docs) {
    const session = doc.data() as Data;
    const examId = String(session.examId ?? '');
    if (!over.has(examId) && known.has(examId)) continue;
    if (session.status !== 'waiting') {
      // Whoever is still within one planned length keeps the rest of it.
      const fairUntil = (toMillis(session.startedAt) ?? 0) + plannedSessionMs(known.get(examId)) + EXAM_CLOSE_GRACE_MS;
      if (now > fairUntil && (await endSession(doc.id, () => true)) === 'completed') done.ended++;
      continue;
    }
    const reason = 'Ujian sudah ditutup sebelum dimulai.';
    const result = await cancelSessionByAdmin(doc.id, SYSTEM, reason);
    if (result.ok !== true) continue;
    done.cancelled++;
    await refundJoinToken(doc.id, SYSTEM);
    await notifyUsers([result.studentId], content.sessionCancelled({ wasCompleted: true, reason }));
  }

  const finished = await adminDb.collection('msat_sessions').where('status', '==', 'completed').get();
  for (const doc of finished.docs) {
    const session = doc.data() as Data;
    if (typeof session.finalScore === 'number' || !Array.isArray(session.stageResponses) || !session.stageResponses.length) continue;
    if (now - (toMillis(session.completedAt) ?? 0) < SCORE_AFTER_MS) continue;
    if (await finalizeSession(doc.id, session)) done.scored++;
  }
  return done;
}

let last = 0;
let busy = false;
/** Runs at most once every `every` ms in this process, and never lets a failure reach the caller. */
export async function closeWhatIsOverSometimes(every = 60_000): Promise<void> {
  if (busy || Date.now() - last < every) return;
  busy = true;
  last = Date.now();
  try {
    const done = await closeWhatIsOver();
    if (done.exams + done.ended + done.cancelled + done.scored) console.log('[msat-closing]', JSON.stringify(done));
  } catch (err) {
    console.error('[msat-closing] failed:', err instanceof Error ? err.message : err);
  } finally {
    busy = false;
  }
}
