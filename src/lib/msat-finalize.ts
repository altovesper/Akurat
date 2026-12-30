import { adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { notifyAdmins } from '@/lib/notify';
import { content } from '@/lib/notification-content';
import { calculateFinalScore, getPredikatFromStageResults, generateConclusions, detectAnomalies } from '@/lib/msat-engine';
import { generateCertificateNo } from '@/lib/exam-validation';
import type { MSATStageResponse } from '@/types/msat';

/**
 * Writes the score, the grade and the conclusions of a finished attempt, and
 * asks for its certificate. Runs when the participant reaches the end, and
 * from the server for attempts that were closed without them. Returns null
 * when no stage was answered.
 */
export async function finalizeSession(id: string, session: FirebaseFirestore.DocumentData) {
  const studentId = session.studentId as string;
  const ref = adminDb.collection('msat_sessions').doc(id);
  const stageResponses = (session.stageResponses ?? []) as MSATStageResponse[];

  if (stageResponses.length === 0) {
    return null;
  }

  // Always recalculate predikat from stage pass/fail (stage-based logic)
  const finalScore = calculateFinalScore(stageResponses);
  const { name: predikat, peringkat, description: predikatDesc } = getPredikatFromStageResults(stageResponses);

  // Generate or update conclusions with stage-based predikat
  let conclusions = session.conclusions ?? null;
  if (!conclusions) {
    conclusions = generateConclusions(stageResponses);
  } else {
    // Update existing conclusions to use stage-based predikat
    conclusions = {
      ...conclusions,
      overall: {
        ...conclusions.overall,
        predikat,
        description: predikatDesc,
      },
    };
  }

  const anomalyFlags = session.anomalyFlags ?? detectAnomalies(stageResponses);

  // Update session with recalculated results
  await ref.update({
    finalScore,
    predikat,
    peringkat,
    conclusions,
    anomalyFlags,
    anomalyNotified: anomalyFlags.length > 0 ? true : (session.anomalyNotified ?? false),
  });

  if (anomalyFlags.length > 0 && !session.anomalyNotified) {
    await notifyAdmins(
      content.anomalyDetected({
        examId: session.examId,
        sessionId: id,
        studentName: session.studentName,
        flags: anomalyFlags,
      })
    );
  }

  // Create certificate request (pending admin approval, not auto-issued).
  // Sessions ended by the proctoring limit never get a certificate.
  let certificateGenerated = false;
  let examTitleForNotice: string | undefined;
  const examUserDoc = await adminDb.collection('exam_users').doc(studentId).get();
  if (examUserDoc.exists() && session.terminated !== true) {
    let examTitle = 'Ujian Kimia';
    examTitleForNotice = examTitle;
    if (session.examId) {
      const examDoc = await adminDb.collection('msat_access_code').doc(session.examId).get();
      if (examDoc.exists()) {
        examTitle = examDoc.data()?.title ?? examTitle;
        examTitleForNotice = examTitle;
      }
    }

    const year = new Date().getFullYear();
    certificateGenerated = await runTransaction(async (tx) => {
      await tx.lock(`exam_certificate:${year}`);

      const existingCert = await adminDb.collection('exam_certificates').where('sessionId', '==', id).limit(1).get();
      if (!existingCert.empty) return false;

      const counterRef = adminDb.collection('counters').doc(`exam_certificates_${year}`);
      const counterSnap = await tx.get(counterRef);
      let current: number;
      if (counterSnap.exists()) {
        current = (counterSnap.data()?.value as number) ?? 0;
      } else {
        const seeded = await adminDb
          .collection('exam_certificates')
          .where('issuedAt', '>=', new Date(`${year}-01-01`))
          .get();
        current = seeded.size;
      }
      const sequence = current + 1;
      await tx.set(counterRef, { value: sequence });

      await tx.set(adminDb.collection('exam_certificates').doc(), {
        userId: studentId,
        sessionId: id,
        examTitle,
        score: finalScore,
        predikat,
        issuedAt: FieldValue.serverTimestamp(),
        certificateNo: generateCertificateNo(sequence, year),
        pdfUrl: null,
        status: 'pending_approval',
        approvedAt: null,
        sentAt: null,
      });
      return true;
    });
  }

  if (certificateGenerated) {
    await notifyAdmins(
      content.certificatePending({
        participant: examUserDoc.data()?.displayName,
        examTitle: examTitleForNotice,
      })
    );
  }

  // Log completion
  await adminDb.collection('audit_logs').add({
    actorId: studentId,
    actorRole: 'student',
    action: 'complete_msat_exam',
    targetId: id,
    targetType: 'msat_session',
    details: {
      examId: session.examId,
      finalScore,
      predikat,
      peringkat,
      stagePath: session.stagePath,
      certificateGenerated,
    },
    timestamp: new Date(),
  });

  return { finalScore, predikat, peringkat, conclusions, stageResponses, anomalyFlags, certificateGenerated };
}
