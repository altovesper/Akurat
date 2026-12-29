import { adminDb } from '@/lib/firebase-admin';
import { FieldValue, pool } from '@/lib/pg-firestore';
import type { NotificationDraft } from '@/lib/notification-content';

/**
 * Notifies people by their sign-in id. Accounts that only take the official exam have no school profile,
 * so theirs stay in `documents`. Never throws: a failed notice must not fail the request that caused it.
 */
export async function notifyUsers(userIds: Array<string | null | undefined>, draft: NotificationDraft | null): Promise<void> {
  if (!draft) return;
  try {
    const ids = [...new Set(userIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
    if (!ids.length) return;
    const { rows } = await pool.query<{ auth_uid: string }>(
      `WITH people AS (SELECT id, auth_uid FROM users WHERE auth_uid = ANY($1)), sent AS (
         INSERT INTO notifications (user_id, kind, title, body, link, dedupe_key) SELECT id, $2, $3, $4, $5, $6 FROM people
         ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = excluded.title, body = excluded.body, link = excluded.link, created_at = now(), read_at = NULL)
       SELECT auth_uid FROM people`,
      [ids, draft.type, draft.title, draft.body, draft.link ?? '', draft.dedupeKey ?? null],
    );
    const known = new Set(rows.map((r) => r.auth_uid));
    for (const userId of ids.filter((id) => !known.has(id))) {
      const record = { userId, type: draft.type, title: draft.title, body: draft.body, link: draft.link ?? null, dedupeKey: draft.dedupeKey ?? null, read: false, createdAt: FieldValue.serverTimestamp() };
      await adminDb.collection('notifications').add(record);
    }
  } catch (err) {
    console.error('[notify] failed:', err);
  }
}

export async function notifyAdmins(draft: NotificationDraft | null): Promise<void> {
  if (!draft) return;
  try {
    const { rows } = await pool.query<{ auth_uid: string }>(`SELECT auth_uid FROM users WHERE role = 'admin' AND is_active`);
    await notifyUsers(rows.map((r) => r.auth_uid), draft);
  } catch (err) {
    console.error('[notify] admins failed:', err);
  }
}
