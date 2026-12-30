import type { Workspace } from '@/features/classroom/types';
import { asServer, asUser, type Sql } from '../db';
import type { Person } from '../session';
import { closeOverdue } from './exams';

/** Grades of one submission or attempt, oldest first. */
export const gradesOf = (column: 'submission_id' | 'attempt_id', row: string) => `coalesce((SELECT jsonb_agg(jsonb_build_object(
  'score', g.score, 'max', g.max_score, 'note', g.note, 'reason', g.reason, 'at', g.created_at) ORDER BY g.revision)
  FROM grade_entries g WHERE g.${column} = ${row}), '[]')`;
export const PHOTO = (u: string) => `coalesce(${u}.photo_url, ${u}.google_photo_url)`;

async function remindDue(sql: Sql, me: Person): Promise<void> {
  await sql(
    `INSERT INTO notifications (user_id, kind, title, body, link, dedupe_key)
     SELECT me(), 'assignment', 'Tugas segera berakhir', a.title, '/kelas/' || a.class_id || '?tugas=' || a.id, 'due:' || a.id
       FROM assignments a JOIN class_members m ON m.class_id = a.class_id AND m.user_id = me() AND m.role = 'student' AND m.left_at IS NULL
       JOIN classes c ON c.id = a.class_id AND c.archived_at IS NULL JOIN users u ON u.id = me()
      WHERE a.status = 'published' AND a.archived_at IS NULL AND a.due_at BETWEEN now() AND now() + interval '24 hours'
        AND coalesce((u.preferences->>'notifications')::boolean, true)
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = me())
     ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
  );
  void me;
}

/** Everything the home, class, material, practice and exam lists need, in one round trip. */
export async function workspace(person: Person): Promise<Workspace> {
  await asServer((sql) => closeOverdue(sql, person.id));
  return asUser(person.id, async (sql) => {
    const staff = person.role !== 'student';
    if (!staff) await remindDue(sql, person);
    const me = await sql.one(
      `SELECT id, display_name AS name, email, role, ${PHOTO('u')} AS photo, google_photo_url AS "googlePhoto", photo_url IS NOT NULL AS "ownPhoto",
              preferences, profile - 'stats' AS profile, exam_intro_seen_at IS NOT NULL AS "examIntroSeen",
              (SELECT jsonb_build_object('name', s.name, 'city', s.city, 'teachers', (SELECT count(*) FROM school_teachers o WHERE o.school_id = s.id AND o.left_at IS NULL))
                 FROM school_teachers t JOIN schools s ON s.id = t.school_id WHERE t.user_id = u.id AND t.left_at IS NULL) AS place,
              role = 'teacher' AND EXISTS (SELECT 1 FROM schools WHERE archived_at IS NULL) AND NOT EXISTS (SELECT 1 FROM school_teachers t WHERE t.user_id = u.id AND t.left_at IS NULL) AS "needsSchool"
         FROM users u WHERE id = me()`,
    );
    const classes = await sql(
      `SELECT c.id, c.subject, c.name, coalesce(c.color->>'name', '') AS color, coalesce(c.color->>'cover', '') AS cover, c.archived_at IS NOT NULL AS archived,
              CASE WHEN m.role = 'teacher' THEN c.join_code END AS code,
              jsonb_build_object('id', t.id, 'name', coalesce(t.display_name, 'Guru'), 'photo', ${PHOTO('t')}) AS teacher,
              (SELECT count(*)::int FROM class_members s WHERE s.class_id = c.id AND s.role = 'student' AND s.left_at IS NULL) AS students,
              coalesce((SELECT jsonb_agg(k.material_id ORDER BY k.shared_at) FROM class_materials k JOIN materials x ON x.id = k.material_id AND x.archived_at IS NULL WHERE k.class_id = c.id), '[]') AS "materialIds",
              (SELECT count(*)::int FROM class_messages x WHERE x.class_id = c.id AND x.sender_id <> me() AND x.removed_at IS NULL AND x.created_at > coalesce(m.chat_read_at, m.joined_at)) AS unread
         FROM class_members m JOIN classes c ON c.id = m.class_id
         LEFT JOIN LATERAL (SELECT u.* FROM class_members o JOIN users u ON u.id = o.user_id WHERE o.class_id = c.id AND o.role = 'teacher' ORDER BY o.joined_at LIMIT 1) t ON true
        WHERE m.user_id = me() AND m.left_at IS NULL AND m.role = $1::class_role ORDER BY c.archived_at IS NOT NULL, c.created_at`,
      [staff ? 'teacher' : 'student'],
    );
    const ids = classes.map((c) => c.id as string);
    const topics = await sql(
      `WITH n AS (SELECT * FROM practice_counts()), b AS (SELECT topic_id, level, max(round(correct * 100.0 / total))::int AS best FROM practice_attempts GROUP BY 1, 2)
       SELECT t.id, t.name, d.name AS module, d.id AS "moduleId", s.name AS subject, t.code, t.description, t.created_by IS NOT DISTINCT FROM me() AS mine,
              ARRAY(SELECT coalesce((SELECT n.n FROM n WHERE n.topic_id = t.id AND n.level = l), 0) FROM generate_series(1, 3) l) AS practice,
              ARRAY(SELECT (SELECT b.best FROM b WHERE b.topic_id = t.id AND b.level = l) FROM generate_series(1, 3) l) AS best
         FROM topics t JOIN modules d ON d.id = t.module_id JOIN subjects s ON s.id = d.subject_id
        WHERE t.archived_at IS NULL AND (t.is_shared OR t.created_by = me() OR $1) ORDER BY s.name, d.position, d.name, t.position, t.name`,
      [person.role === 'admin'],
    );
    const materials = await sql(
      `SELECT m.id, m.title, m.summary, m.topic_id AS "topicId", t.name AS topic, d.name AS module, s.name AS subject, m.minutes, m.cover->'board' AS cover, coalesce(m.cover->>'color', '') AS color,
              count(x.id)::int AS sections, count(r.section_id)::int AS read, m.status, m.created_by = me() AS mine, u.display_name AS author, m.created_at AS "createdAt"
         FROM materials m JOIN topics t ON t.id = m.topic_id JOIN modules d ON d.id = t.module_id JOIN subjects s ON s.id = d.subject_id JOIN users u ON u.id = m.created_by
         LEFT JOIN material_sections x ON x.material_id = m.id LEFT JOIN material_reads r ON r.section_id = x.id AND r.user_id = me()
        WHERE m.archived_at IS NULL AND (m.status = 'published' OR m.created_by = me())
        GROUP BY m.id, t.id, d.id, s.id, u.id ORDER BY d.position, d.name, m.position, t.position, m.created_at`,
    );
    const assignments = await sql(
      `SELECT a.id, a.class_id AS "classId", a.title, a.instructions, a.media, a.due_at AS "dueAt", a.max_score::float8 AS "maxScore", a.allow_late AS "allowLate", a.status,
              (SELECT jsonb_build_object('body', s.body, 'links', s.links, 'late', s.is_late, 'at', CASE WHEN s.submitted_at_known THEN s.submitted_at END, 'grades', ${gradesOf('submission_id', 's.id')})
                 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = me()) AS submission,
              CASE WHEN $2 THEN (SELECT count(*)::int FROM submissions s WHERE s.assignment_id = a.id) ELSE 0 END AS submitted,
              CASE WHEN $2 THEN (SELECT count(*)::int FROM submissions s WHERE s.assignment_id = a.id AND EXISTS (SELECT 1 FROM grade_entries g WHERE g.submission_id = s.id)) ELSE 0 END AS graded
         FROM assignments a WHERE a.class_id = ANY($1::uuid[]) AND a.archived_at IS NULL ORDER BY a.due_at NULLS LAST, a.created_at`,
      [ids, staff],
    );
    const exams = await sql(
      `SELECT e.id, e.class_id AS "classId", e.title, e.mode, e.opens_at AS "opensAt", e.closes_at AS "closesAt", e.duration_minutes AS minutes, e.max_attempts AS "maxAttempts", e.shuffle, e.guards, e.status,
              e.results_released_at IS NOT NULL AS released, f.questions, f.topics, x.code, coalesce(n.working, 0) AS working, coalesce(n.finished, 0) AS finished,
              CASE WHEN $2 THEN (SELECT round(avg(g.percent))::int FROM (SELECT DISTINCT ON (a.id) g.score / g.max_score * 100 AS percent FROM attempts a JOIN grade_entries g ON g.attempt_id = a.id WHERE a.exam_id = e.id ORDER BY a.id, g.revision DESC) g) END AS average,
              CASE WHEN $2 THEN '[]' ELSE coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'number', a.number, 'status', a.status, 'startedAt', a.started_at, 'finishedAt', a.finished_at, 'grades', ${gradesOf('attempt_id', 'a.id')}) ORDER BY a.number)
                FROM attempts a WHERE a.exam_id = e.id AND a.student_id = me()), '[]') END AS attempts
         FROM exams e LEFT JOIN exam_codes x ON x.exam_id = e.id, LATERAL exam_facts(e.id) f LEFT JOIN LATERAL exam_counts(e.id) n ON true
        WHERE e.class_id = ANY($1::uuid[]) ORDER BY e.opens_at NULLS LAST, e.created_at`,
      [ids, staff],
    );
    const activities = await sql(
      `SELECT v.id, v.class_id AS "classId", v.kind, v.title, v.note, v.topic_id AS "topicId", v.material_id AS "materialId", v.practice_level AS level, v.starts_at AS at,
              (SELECT max(round(p.correct * 100.0 / p.total))::int FROM practice_attempts p WHERE p.topic_id = v.topic_id AND p.level = v.practice_level AND p.finished_at >= v.created_at) AS result
         FROM class_activities v WHERE v.class_id = ANY($1::uuid[]) AND v.archived_at IS NULL ORDER BY v.starts_at`,
      [ids],
    );
    const plan = await sql(`SELECT id, to_char(day, 'YYYY-MM-DD') AS day, title, material_id AS "materialId", done_at IS NOT NULL AS done FROM study_plan_items WHERE day > current_date - 60 ORDER BY day, created_at`);
    const notices = await sql(`SELECT id, kind, title, body, link, created_at AS at, read_at IS NOT NULL AS read FROM notifications ORDER BY created_at DESC LIMIT 40`);
    const direct = await sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM direct_messages WHERE receiver_id = me() AND read_at IS NULL`);
    return { now: new Date().toISOString(), me, classes, topics, materials, assignments, exams, activities, plan, notices, directUnread: direct?.n ?? 0 } as unknown as Workspace;
  });
}
