import { NextRequest, NextResponse } from 'next/server';
import { notifyUsers } from '@/lib/notify';
import { content } from '@/lib/notification-content';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { generateCertificateNo } from '@/lib/exam-validation';
import { FieldValue } from '@/lib/pg-firestore';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/certificates — list all certificates with optional status filter
 * PATCH /api/admin/certificates — approve or send certificate
 */
export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const limitParam = parseInt(url.searchParams.get('limit') ?? '50', 10);
  const limit = Math.min(Math.max(limitParam, 1), 5000);

  try {
    let query: FirebaseFirestore.Query = adminDb.collection('exam_certificates');

    if (status && ['pending_approval', 'approved', 'sent', 'revoked'].includes(status)) {
      query = query.where('status', '==', status);
    }

    const snap = await query.limit(limit).get();

    // One read for every name, instead of one read per certificate.
    const people = new Map(snap.empty ? [] : (await adminDb.collection('exam_users').limit(5000).get()).docs.map((doc) => [doc.id, doc.data()] as const));
    const certificates: Record<string, unknown>[] = snap.docs.map((doc) => {
      const data = doc.data();
      const person = people.get(data.userId);
      return { id: doc.id, ...data, userName: person?.displayName ?? 'Akun terhapus', userEmail: person?.email ?? '' };
    });

    // Sort by issuedAt descending in memory
    certificates.sort((a, b) => {
      const aTime = (a.issuedAt as { _seconds?: number })?._seconds ?? 0;
      const bTime = (b.issuedAt as { _seconds?: number })?._seconds ?? 0;
      return bTime - aTime;
    });

    return NextResponse.json({ certificates, total: certificates.length });
  } catch (err) {
    console.error('Admin certificates list error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const { certificateId, action } = body as { certificateId?: string; action?: string };

  if (!certificateId || !action) {
    return NextResponse.json({ error: 'certificateId and action required' }, { status: 400 });
  }

  try {
    const certRef = adminDb.collection('exam_certificates').doc(certificateId);
    const certSnap = await certRef.get();

    if (!certSnap.exists()) {
      return NextResponse.json({ error: 'Sertifikat tidak ditemukan' }, { status: 404 });
    }

    const certData = certSnap.data()!;

    if (certData.status === 'revoked' && action !== 'restore') {
      return NextResponse.json({ error: 'Sertifikat telah dicabut.' }, { status: 409 });
    }

    if (action === 'approve') {
      if (certData.status !== 'pending_approval') return NextResponse.json({ error: 'Hanya sertifikat yang menunggu persetujuan yang dapat disetujui.' }, { status: 409 });
      await certRef.update({
        status: 'approved',
        approvedAt: FieldValue.serverTimestamp(),
      });

      // Audit log
      await adminDb.collection('audit_logs').add({
        actorId: admin.uid,
        actorRole: 'admin',
        action: 'approve_certificate',
        targetId: certificateId,
        targetType: 'exam_certificate',
        details: { userId: certData.userId, examTitle: certData.examTitle },
        timestamp: FieldValue.serverTimestamp(),
      });

      await notifyUsers([certData.userId], content.certificateStatus({ status: 'approved', examTitle: certData.examTitle, certificateId }));
      return NextResponse.json({ success: true, status: 'approved' });
    }

    if (action === 'send') {
      if (certData.status !== 'approved') return NextResponse.json({ error: 'Hanya sertifikat yang disetujui yang dapat dikirim.' }, { status: 409 });
      // Mark as sent — actual email sending can be added later
      await certRef.update({
        status: 'sent',
        sentAt: FieldValue.serverTimestamp(),
      });

      // Audit log
      await adminDb.collection('audit_logs').add({
        actorId: admin.uid,
        actorRole: 'admin',
        action: 'send_certificate',
        targetId: certificateId,
        targetType: 'exam_certificate',
        details: { userId: certData.userId, examTitle: certData.examTitle },
        timestamp: FieldValue.serverTimestamp(),
      });

      await notifyUsers([certData.userId], content.certificateStatus({ status: 'sent', examTitle: certData.examTitle, certificateId }));
      return NextResponse.json({ success: true, status: 'sent' });
    }

    if (action === 'revoke') {
      await certRef.update({ status: 'revoked', revokedAt: FieldValue.serverTimestamp(), revokedBy: admin.uid });
      await adminDb
        .collection('audit_logs')
        .add({
          actorId: admin.uid,
          actorRole: 'admin',
          action: 'revoke_certificate',
          targetId: certificateId,
          targetType: 'exam_certificate',
          details: { userId: certData.userId, previousStatus: certData.status },
          timestamp: FieldValue.serverTimestamp(),
        });
      await notifyUsers([certData.userId], content.certificateStatus({ status: 'revoked', examTitle: certData.examTitle, certificateId }));
      return NextResponse.json({ success: true, status: 'revoked' });
    }

    if (action === 'restore') {
      await certRef.update({ status: 'approved', revokedAt: null, revokedBy: null, approvedAt: FieldValue.serverTimestamp() });
      await adminDb
        .collection('audit_logs')
        .add({ actorId: admin.uid, actorRole: 'admin', action: 'restore_certificate', targetId: certificateId, targetType: 'exam_certificate', details: { userId: certData.userId }, timestamp: FieldValue.serverTimestamp() });
      await notifyUsers([certData.userId], content.certificateStatus({ status: 'restored', examTitle: certData.examTitle, certificateId }));
      return NextResponse.json({ success: true, status: 'approved' });
    }

    return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });
  } catch (err) {
    console.error('Admin certificate action error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

/**
 * POST /api/admin/certificates — generate certificates for completed sessions without one
 * Body: { sessionId?: string } — if provided, generate for that session only
 *        if not provided, generate for all completed sessions without certificates
 * Body: { count: true } — only say how many are missing
 */
export async function POST(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is ok */
  }

  const { sessionId } = body as { sessionId?: string };

  try {
    const generated: string[] = [];

    if (sessionId) {
      // Generate for a specific session
      const sessionDoc = await adminDb.collection('msat_sessions').doc(sessionId).get();
      if (!sessionDoc.exists()) {
        return NextResponse.json({ error: 'Sesi tidak ditemukan' }, { status: 404 });
      }
      const session = sessionDoc.data()!;

      // Check if certificate already exists
      const existingCert = await adminDb.collection('exam_certificates').where('sessionId', '==', sessionId).limit(1).get();
      if (!existingCert.empty) {
        return NextResponse.json({ error: 'Sertifikat sudah ada untuk sesi ini' }, { status: 409 });
      }

      const certId = await createCertificate(sessionDoc.id, session);
      if (certId) generated.push(certId);
    } else {
      // Generate for all completed sessions without certificates
      const [completedSnap, certSnap, peopleSnap] = await Promise.all([
        adminDb.collection('msat_sessions').where('status', '==', 'completed').get(),
        adminDb.collection('exam_certificates').get(),
        adminDb.collection('exam_users').get(),
      ]);
      const having = new Set(certSnap.docs.map((d) => d.data().sessionId));
      const people = new Set(peopleSnap.docs.map((d) => d.id));
      // Attempts that were cut short never get a certificate.
      const missing = completedSnap.docs.filter((d) => !having.has(d.id) && d.data().terminated !== true && people.has(d.data().studentId));
      // The admin is asked first, with the number of certificates it would make.
      if (body.count === true) return NextResponse.json({ missing: missing.length });

      for (const doc of missing) {
        const session = doc.data();

        const certId = await createCertificate(doc.id, session);
        if (certId) generated.push(certId);
      }
    }

    return NextResponse.json({ success: true, generated: generated.length, ids: generated });
  } catch (err) {
    console.error('Admin certificate generation error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

async function createCertificate(sessionId: string, session: FirebaseFirestore.DocumentData): Promise<string | null> {
  const userId = session.studentId;
  if (!userId) return null;

  // Check if user is an exam_user
  const examUserDoc = await adminDb.collection('exam_users').doc(userId).get();
  if (!examUserDoc.exists()) return null;

  // Get exam title
  let examTitle = 'Ujian Kimia';
  if (session.examId) {
    const examDoc = await adminDb.collection('msat_access_code').doc(session.examId).get();
    if (examDoc.exists()) examTitle = examDoc.data()?.title ?? examTitle;
  }

  // Calculate score and predikat
  const stageResponses = session.stageResponses as Array<{ stageNumber: number; totalCorrect: number; passed: boolean }> | undefined;
  const finalScore = session.finalScore ?? (stageResponses ? Math.round((stageResponses.reduce((sum, sr) => sum + sr.totalCorrect, 0) / Math.max(stageResponses.length, 1) / 12) * 100) : 0);
  const predikat = session.predikat ?? getPredikat(finalScore);

  // Generate certificate number
  const year = new Date().getFullYear();
  const countSnap = await adminDb
    .collection('exam_certificates')
    .where('issuedAt', '>=', new Date(`${year}-01-01`))
    .get();
  const sequence = countSnap.size + 1;
  const certificateNo = generateCertificateNo(sequence, year);

  const certRef = await adminDb.collection('exam_certificates').add({
    userId,
    sessionId,
    examTitle,
    score: finalScore,
    predikat,
    issuedAt: FieldValue.serverTimestamp(),
    certificateNo,
    pdfUrl: null,
    status: 'pending_approval',
    approvedAt: null,
    sentAt: null,
  });

  return certRef.id;
}

function getPredikat(score: number): string {
  if (score >= 90) return 'Istimewa';
  if (score >= 80) return 'Unggul';
  if (score >= 70) return 'Madya';
  if (score >= 60) return 'Semenjana';
  return 'Terbatas';
}
