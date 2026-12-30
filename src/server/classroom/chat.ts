import type { ChatMessage, Contact, DirectMessage } from '@/features/classroom/types';
import { asServer, asUser } from '../db';
import { blocks, id, maybeId, text, type Input } from '../input';
import { Refused, type Person } from '../session';
import { notify, studentsOf } from './notices';
import { PHOTO } from './workspace';

export const chatActions = {
  'chat.send': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const media = blocks(input.media, 'Lampiran').slice(0, 4);
      const body = text(input.body, 'Pesan', 4000, media.length > 0);
      const classId = id(input.classId, 'Kelas');
      const allowed = await sql.one('SELECT 1 FROM classes WHERE id = $1 AND in_class(id) AND archived_at IS NULL', [classId]);
      if (!allowed) throw new Refused('Obrolan kelas ini sudah ditutup.', 403);
      await sql(
        `INSERT INTO class_messages (class_id, sender_id, body, media, reply_to, assignment_id, material_id, exam_id) VALUES ($1, me(), $2, $3, $4, $5, $6, $7)`,
        [classId, body, JSON.stringify(media), maybeId(input.replyTo), maybeId(input.assignmentId), maybeId(input.materialId), maybeId(input.examId)],
      );
      await sql('UPDATE class_members SET chat_read_at = now() WHERE class_id = $1 AND user_id = me()', [classId]);
      return {};
    }),
  'chat.pin': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const row = await sql.one(`UPDATE class_messages SET pinned_at = CASE WHEN pinned_at IS NULL THEN now() END, pinned_by = CASE WHEN pinned_at IS NULL THEN me() END WHERE id = $1 RETURNING id`, [id(input.id, 'Pesan')]);
      if (!row) throw new Refused('Hanya guru yang bisa menyematkan pesan.', 403);
      return {};
    }),
  /** People may take back their own message; the teacher of the class may remove any. */
  'chat.remove': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const row = await sql.one(
        `UPDATE class_messages m SET removed_at = now(), pinned_at = NULL, pinned_by = NULL WHERE m.id = $1 AND (m.sender_id = $2 OR EXISTS (SELECT 1 FROM class_members t WHERE t.class_id = m.class_id AND t.user_id = $2 AND t.role = 'teacher' AND t.left_at IS NULL)) RETURNING m.id`,
        [id(input.id, 'Pesan'), person.id],
      );
      if (!row) throw new Refused('Pesan ini tidak bisa kamu hapus.', 403);
      return {};
    }),
  'chat.announce': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const classId = id(input.classId, 'Kelas');
      const klass = await sql.one<{ name: string }>(`SELECT subject || ' ' || name AS name FROM classes WHERE id = $1 AND in_class(id, 'teacher')`, [classId]);
      if (!klass) throw new Refused('Kelas ini tidak ditemukan.', 404);
      const body = text(input.body, 'Pengumuman', 2000);
      await sql(`INSERT INTO class_messages (class_id, sender_id, body, pinned_at, pinned_by) VALUES ($1, me(), $2, now(), me())`, [classId, body]);
      await asServer(async (server) => notify(server, await studentsOf(server, classId), { kind: 'class', title: `Pengumuman ${klass.name}`, body, link: `/kelas/${classId}/obrolan` }));
      return {};
    }),

  'direct.send': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const to = id(input.to, 'Penerima');
      const body = text(input.body, 'Pesan', 4000);
      // Private messages only exist between a teacher and a student who share a class.
      const pair = await sql.one<{ teacher: boolean }>(
        `SELECT b.role = 'teacher' AS teacher FROM class_members a JOIN class_members b USING (class_id) WHERE a.user_id = $1 AND b.user_id = $2 AND a.left_at IS NULL AND b.left_at IS NULL AND a.role <> b.role LIMIT 1`,
        [person.id, to],
      );
      const known = pair ?? (await sql.one<{ teacher: boolean }>(`SELECT u.role <> 'student' AS teacher FROM direct_messages d JOIN users u ON u.id = $2 WHERE (d.sender_id, d.receiver_id) IN (($1, $2), ($2, $1)) LIMIT 1`, [person.id, to]));
      if (!known) throw new Refused('Kamu hanya bisa mengirim pesan ke guru atau siswa di kelasmu.', 403);
      await sql('INSERT INTO direct_messages (sender_id, receiver_id, body) VALUES ($1, $2, $3)', [person.id, to, body]);
      await notify(sql, [to], { kind: 'message', title: `Pesan dari ${person.name}`, body, link: `${known.teacher ? '/teacher/messages' : '/pesan'}?dengan=${person.id}`, key: `dm:${person.id}` });
      return {};
    }),
};

export const chatViews = {
  chat: (person: Person, input: Input): Promise<{ messages: ChatMessage[]; more: boolean }> =>
    asUser(person.id, async (sql) => {
      const classId = id(input.classId, 'Kelas');
      const size = Math.min(500, Math.max(60, Number(input.size) || 60));
      const rows = await sql(
        `SELECT * FROM (SELECT m.id, m.sender_id AS "senderId", u.display_name AS name, ${PHOTO('u')} AS photo, u.role <> 'student' AS teacher, m.body, m.media, m.reply_to AS "replyTo", m.assignment_id AS "assignmentId",
                m.material_id AS "materialId", m.exam_id AS "examId", m.pinned_at IS NOT NULL AS pinned, m.created_at AS at, row_number() OVER (ORDER BY m.created_at DESC) AS n
           FROM class_messages m JOIN users u ON u.id = m.sender_id WHERE m.class_id = $1 AND m.removed_at IS NULL) x WHERE n <= $2 OR pinned ORDER BY at`,
        [classId, size + 1],
      );
      await sql('UPDATE class_members SET chat_read_at = now() WHERE class_id = $1 AND user_id = me()', [classId]);
      return { messages: rows as unknown as ChatMessage[], more: rows.length > size };
    }),
  contacts: (person: Person): Promise<{ contacts: Contact[] }> =>
    asServer(async (sql) => ({
      contacts: (await sql(
        `WITH people AS (
           SELECT b.user_id AS id, array_agg(DISTINCT c.subject || ' ' || c.name) AS classes FROM class_members a JOIN class_members b USING (class_id) JOIN classes c ON c.id = class_id
            WHERE a.user_id = $1 AND a.left_at IS NULL AND b.left_at IS NULL AND b.role <> a.role AND c.archived_at IS NULL GROUP BY 1
           UNION ALL SELECT DISTINCT CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END, '{}'::text[] FROM direct_messages WHERE $1 IN (sender_id, receiver_id))
         SELECT u.id, u.display_name AS name, ${PHOTO('u')} AS photo, u.role, p.classes, l.body AS last, coalesce(l.sender_id = $1, false) AS "lastMine", l.created_at AS at,
                (SELECT count(*)::int FROM direct_messages d WHERE d.receiver_id = $1 AND d.sender_id = u.id AND d.read_at IS NULL) AS unread
           FROM (SELECT DISTINCT ON (id) id, classes FROM people ORDER BY id, cardinality(classes) DESC) p JOIN users u ON u.id = p.id
           LEFT JOIN LATERAL (SELECT * FROM direct_messages d WHERE (d.sender_id, d.receiver_id) IN (($1, u.id), (u.id, $1)) ORDER BY d.created_at DESC LIMIT 1) l ON true
          ORDER BY l.created_at DESC NULLS LAST, u.display_name`,
        [person.id],
      )) as unknown as Contact[],
    })),
  direct: (person: Person, input: Input): Promise<{ messages: DirectMessage[] }> =>
    asUser(person.id, async (sql) => {
      const other = id(input.with, 'Penerima');
      await sql('UPDATE direct_messages SET read_at = now() WHERE sender_id = $1 AND receiver_id = me() AND read_at IS NULL', [other]);
      const messages = await sql(
        `SELECT * FROM (SELECT id, sender_id = me() AS mine, body, created_at AS at, read_at IS NOT NULL AS read FROM direct_messages WHERE $1 IN (sender_id, receiver_id) ORDER BY created_at DESC LIMIT 300) x ORDER BY at`,
        [other],
      );
      return { messages: messages as unknown as DirectMessage[] };
    }),
};
