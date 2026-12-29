import type { Sql } from '../db';

interface Notice {
  kind: string;
  title: string;
  body: string;
  link: string;
  key?: string;
}
const short = (value: string, max = 90) => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

/** Links are the app's own routes, so a notice opens the exact item. Runs inside the caller's transaction. */
export async function notify(sql: Sql, people: string[], notice: Notice): Promise<void> {
  if (!people.length) return;
  await sql(
    `INSERT INTO notifications (user_id, kind, title, body, link, dedupe_key)
     SELECT u.id, $2, $3, $4, $5, $6 FROM users u WHERE u.id = ANY($1::uuid[]) AND coalesce((u.preferences->>'notifications')::boolean, true)
     ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = excluded.title, body = excluded.body, link = excluded.link, created_at = now(), read_at = NULL`,
    [[...new Set(people)], notice.kind, short(notice.title, 80), short(notice.body), notice.link, notice.key ?? null],
  );
}
export const studentsOf = async (sql: Sql, classId: string) =>
  (await sql<{ user_id: string }>(`SELECT user_id FROM class_members WHERE class_id = $1 AND role = 'student' AND left_at IS NULL`, [classId])).map((r) => r.user_id);
export const teachersOf = async (sql: Sql, classId: string) =>
  (await sql<{ user_id: string }>(`SELECT user_id FROM class_members WHERE class_id = $1 AND role = 'teacher' AND left_at IS NULL`, [classId])).map((r) => r.user_id);
