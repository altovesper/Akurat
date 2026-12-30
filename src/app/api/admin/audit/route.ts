import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';
import { pool } from '@/lib/pg-firestore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const requestedLimit = Number.parseInt(searchParams.get('limit') || '50', 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 1000) : 50;

  const snap = await adminDb.collection('audit_logs').orderBy('timestamp', 'desc').limit(limit).get();

  const rows: Array<Record<string, unknown>> = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // The trail keeps ids only; people read names.
  const ids = Array.from(new Set(rows.flatMap((r) => [r.actorId, r.targetId]).filter((id): id is string => typeof id === 'string' && id.length > 0)));
  const { rows: people } = await pool.query<{ id: string; name: string | null; email: string | null }>(
    `SELECT auth_uid AS id, display_name AS name, email FROM users WHERE auth_uid = ANY($1)
      UNION ALL SELECT id, data->>'displayName', data->>'email' FROM documents WHERE collection = 'exam_users' AND data->>'displayName' <> '' AND id = ANY($1)`,
    [ids]
  );
  const who = new Map(people.map((p) => [p.id, p]));
  const logs = rows.map((r) => ({ ...r, actorName: r.actorName ?? who.get(r.actorId as string)?.name, actorEmail: r.actorEmail ?? who.get(r.actorId as string)?.email, targetName: who.get(r.targetId as string)?.name }));
  return NextResponse.json({ logs }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
