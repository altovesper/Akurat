import { NextRequest, NextResponse } from 'next/server';
import { adminDb, runTransaction } from '@/lib/firebase-admin';
import { FieldValue } from '@/lib/pg-firestore';
import { verifyAdmin } from '@/lib/auth-helpers';
import { toMillis } from '@/lib/msat-session';
import { getPaymentSettings, validateSwitch } from '@/lib/payment-settings';
import {
  PAYMENT_AUDIT_ACTION,
  PAYMENT_SETTINGS_COLLECTION,
  PAYMENT_SETTINGS_DOC,
} from '@/lib/payment-config';

export const dynamic = 'force-dynamic';

async function loadHistory() {
  const snap = await adminDb.collection('audit_logs')
    .where('action', '==', PAYMENT_AUDIT_ACTION)
    .orderBy('timestamp', 'desc')
    .limit(100)
    .get();
  return snap.docs.map((d) => {
    const data = d.data();
    const details = (data.details ?? {}) as Record<string, unknown>;
    return {
      id: d.id,
      actorId: data.actorId as string,
      actorName: (details.actorName as string) ?? '',
      actorEmail: (details.actorEmail as string) ?? '',
      from: details.from === true,
      to: details.to === true,
      reason: (details.reason as string) ?? '',
      ip: (details.ip as string) ?? '',
      atMs: toMillis(data.timestamp),
    };
  });
}

function shape(settings: Awaited<ReturnType<typeof getPaymentSettings>>) {
  return { enabled: settings.qrisEnabled, updatedAtMs: settings.updatedAtMs, updatedByName: settings.updatedByName };
}

export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const [settings, history] = await Promise.all([getPaymentSettings(), loadHistory()]);
    return NextResponse.json({ state: shape(settings), history });
  } catch (err) {
    console.error('[admin/payment-settings GET]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body: { enabled?: unknown; reason?: unknown };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  try {
    const adminDoc = await adminDb.collection('users').doc(admin.uid).get();
    const actorName = (adminDoc.data()?.displayName as string) ?? '';
    const actorEmail = (adminDoc.data()?.email as string) ?? admin.email ?? '';
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? req.headers.get('x-real-ip') ?? '';
    const ref = adminDb.collection(PAYMENT_SETTINGS_COLLECTION).doc(PAYMENT_SETTINGS_DOC);

    const outcome = await runTransaction(async (tx) => {
      await tx.lock('payment_settings');
      const snap = await tx.get(ref);
      const current = !(snap.exists() && snap.data()?.qrisEnabled === false);
      const check = validateSwitch(body.enabled, body.reason, current);
      if (check.ok !== true) return { error: (check as { error: string }).error, status: 400 as const };

      await tx.set(ref, {
        qrisEnabled: check.enabled,
        updatedAt: FieldValue.serverTimestamp(),
        updatedById: admin.uid,
        updatedByName: actorName || actorEmail,
      });
      await tx.set(adminDb.collection('audit_logs').doc(), {
        actorId: admin.uid,
        actorRole: 'admin',
        action: PAYMENT_AUDIT_ACTION,
        targetId: PAYMENT_SETTINGS_DOC,
        targetType: 'config',
        details: { from: current, to: check.enabled, reason: check.reason, actorName, actorEmail, ip },
        timestamp: FieldValue.serverTimestamp(),
      });
      return { ok: true as const };
    });

    if ('error' in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });

    const [settings, history] = await Promise.all([getPaymentSettings(), loadHistory()]);
    return NextResponse.json({ state: shape(settings), history });
  } catch (err) {
    console.error('[admin/payment-settings PUT]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
