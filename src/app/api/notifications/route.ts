import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase-admin';
import { pool } from '@/lib/pg-firestore';

export const dynamic = 'force-dynamic';

async function uidOf(req: NextRequest): Promise<string | null> {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return adminAuth.verifyIdToken(header.slice(7)).then((t) => t.uid, () => null);
}

/** Notices for the admin and official exam pages. Exam-only accounts still keep theirs in `documents`. */
export async function GET(req: NextRequest) {
  const uid = await uidOf(req);
  if (!uid) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { rows } = await pool.query(
    `SELECT n.id::text, n.kind AS type, n.title, n.body, n.link, n.read_at IS NOT NULL AS read, extract(epoch FROM n.created_at)::float8 AS at FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.auth_uid = $1
     UNION ALL SELECT id, data->>'type', data->>'title', data->>'body', data->>'link', coalesce((data->>'read')::boolean, false), extract(epoch FROM created_at)::float8 FROM documents d
      WHERE collection = 'notifications' AND data->>'userId' = $1 AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.legacy_id = d.id) ORDER BY at DESC LIMIT 30`,
    [uid],
  );
  return NextResponse.json({ notifications: rows }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const uid = await uidOf(req);
  if (!uid) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === 'string' ? body.id : null;
  await pool.query('UPDATE notifications n SET read_at = now() FROM users u WHERE u.id = n.user_id AND u.auth_uid = $1 AND n.read_at IS NULL AND ($2::text IS NULL OR n.id::text = $2)', [uid, id]);
  await pool.query(`UPDATE documents SET data = data || '{"read": true}', updated_at = now() WHERE collection = 'notifications' AND data->>'userId' = $1 AND ($2::text IS NULL OR id = $2)`, [uid, id]);
  return NextResponse.json({ ok: true });
}
