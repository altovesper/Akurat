import { isFilled, isRight } from '@/features/classroom/scoring';
import type { Answer, JoinPreview, Kind, MaterialDetail, PracticeCheck, Question } from '@/features/classroom/types';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { asServer, asUser, type Sql } from '../db';
import { address, day, id, list, maybeId, text, whole, type Input } from '../input';
import { Refused, type Person } from '../session';
import { notify, teachersOf } from './notices';

async function preview(sql: Sql, person: Person, input: Input): Promise<(JoinPreview & { archived: boolean }) | undefined> {
  const code = String(input.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return undefined;
  return sql.one(
    `SELECT c.id, c.subject, c.name, coalesce(c.color->>'name', '') AS color, coalesce(c.color->>'cover', '') AS cover, c.archived_at IS NOT NULL AS archived, coalesce(t.display_name, 'Guru') AS teacher,
            (SELECT count(*)::int FROM class_members s WHERE s.class_id = c.id AND s.role = 'student' AND s.left_at IS NULL) AS students,
            EXISTS (SELECT 1 FROM class_members s WHERE s.class_id = c.id AND s.user_id = $2 AND s.left_at IS NULL) AS joined,
            (SELECT count(*)::int FROM class_materials m WHERE m.class_id = c.id) AS materials,
            (SELECT count(*)::int FROM assignments a WHERE a.class_id = c.id AND a.status = 'published' AND a.archived_at IS NULL AND (a.due_at IS NULL OR a.due_at > now())) AS waiting
       FROM classes c LEFT JOIN LATERAL (SELECT u.display_name FROM class_members o JOIN users u ON u.id = o.user_id WHERE o.class_id = c.id AND o.role = 'teacher' ORDER BY o.joined_at LIMIT 1) t ON true WHERE c.join_code = $1`,
    [code, person.id],
  );
}

interface PracticeRow {
  id: string;
  kind: Kind;
  intro: string;
  stem: string;
  options: Question['options'];
  media: Question['media'];
  answer: Answer;
  explanation: string;
  explanation_media: PracticeCheck['media'];
}
/** Practice questions this person may use. `may_practise` holds the rule, so list, check and result agree. */
const practiceRows = (sql: Sql, where: string, params: unknown[]) =>
  sql<PracticeRow>(
    `SELECT q.id, q.kind, q.intro, q.stem, q.options, q.media, a.answer, a.explanation, a.media AS explanation_media FROM questions q JOIN question_answers a ON a.question_id = q.id JOIN topics t ON t.id = q.topic_id WHERE may_practise(q) AND ${where}`,
    params,
  );
const as = (sql: Sql, person: Person) => sql("SELECT set_config('app.user_id', $1, true)", [person.id]);

export const studentActions = {
  'class.join': (person: Person, input: Input) =>
    asServer(async (sql) => {
      if (person.role !== 'student') throw new Refused('Kode kelas hanya untuk akun siswa.', 403);
      const found = await preview(sql, person, input);
      if (!found || found.archived) throw new Refused('Kode itu tidak ditemukan. Cek lagi hurufnya, atau tanya gurumu.', 404);
      if (found.joined) return { classId: found.id };
      await sql(
        `INSERT INTO class_members (class_id, user_id, role) VALUES ($1, $2, 'student') ON CONFLICT (class_id, user_id) DO UPDATE SET left_at = NULL, joined_at = now() WHERE class_members.role = 'student'`,
        [found.id, person.id],
      );
      await notify(sql, await teachersOf(sql, found.id), { kind: 'class', title: 'Siswa baru bergabung', body: `${person.name} masuk ke ${found.subject} ${found.name}`, link: `/teacher/kelas/${found.id}/siswa` });
      return { classId: found.id };
    }),

  'class.leave': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const classId = id(input.classId, 'Kelas');
      const left = await sql.one<{ name: string }>(
        `UPDATE class_members m SET left_at = now() FROM classes c WHERE c.id = m.class_id AND m.class_id = $1 AND m.user_id = $2 AND m.role = 'student' AND m.left_at IS NULL RETURNING c.subject || ' ' || c.name AS name`,
        [classId, person.id],
      );
      if (left) await notify(sql, await teachersOf(sql, classId), { kind: 'class', title: 'Siswa keluar dari kelas', body: `${person.name} keluar dari ${left.name}`, link: `/teacher/kelas/${classId}/siswa` });
      return {};
    }),

  'assignment.submit': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const assignmentId = id(input.assignmentId, 'Tugas');
      const body = text(input.body, 'Jawaban', 20_000, true);
      const links = list(input.links).filter((l) => typeof l === 'string' && l.trim()).slice(0, 5).map((l) => address(l));
      if (!body && !links.length) throw new Refused('Tulis jawabanmu atau tempel tautannya dulu.');
      const a = await sql.one(
        `SELECT a.title, a.class_id, a.due_at, a.allow_late, c.archived_at FROM assignments a JOIN classes c ON c.id = a.class_id JOIN class_members m ON m.class_id = a.class_id AND m.user_id = $2 AND m.role = 'student' AND m.left_at IS NULL
          WHERE a.id = $1 AND a.status = 'published' AND a.archived_at IS NULL FOR SHARE OF a`,
        [assignmentId, person.id],
      );
      if (!a) throw new Refused('Tugas ini tidak ditemukan.', 404);
      if (a.archived_at) throw new Refused('Kelas ini sudah diarsipkan, jadi tugasnya tidak bisa dikirim lagi.');
      const late = !!a.due_at && Date.now() > a.due_at.getTime();
      if (late && !a.allow_late) throw new Refused('Tenggatnya sudah lewat dan gurumu tidak menerima kiriman terlambat.');
      const old = await sql.one<{ id: string; graded: boolean }>(`SELECT s.id, EXISTS (SELECT 1 FROM grade_entries g WHERE g.submission_id = s.id) AS graded FROM submissions s WHERE s.assignment_id = $1 AND s.student_id = $2 FOR UPDATE`, [assignmentId, person.id]);
      if (old?.graded) throw new Refused('Tugas ini sudah dinilai, jadi tidak bisa diganti. Bicarakan dengan gurumu kalau ada yang salah.');
      await sql(
        `INSERT INTO submissions (assignment_id, student_id, body, links, is_late) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (assignment_id, student_id) DO UPDATE SET body = excluded.body, links = excluded.links, is_late = excluded.is_late, submitted_at = now(), submitted_at_known = true`,
        [assignmentId, person.id, body, JSON.stringify(links), late],
      );
      await notify(sql, await teachersOf(sql, a.class_id), {
        kind: 'assignment', title: late ? 'Tugas dikumpulkan, terlambat' : 'Tugas dikumpulkan', body: `${person.name}, ${a.title}`, link: `/teacher/nilai/${assignmentId}`, key: `submit:${assignmentId}`,
      });
      return {};
    }),

  'material.read': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      await sql(
        `INSERT INTO material_reads (user_id, section_id) SELECT me(), s.id FROM material_sections s JOIN materials m ON m.id = s.material_id WHERE s.id = $1 AND m.archived_at IS NULL AND (m.status = 'published' OR m.created_by = me()) ON CONFLICT DO NOTHING`,
        [id(input.sectionId, 'Bagian materi')],
      );
      return {};
    }),

  'plan.add': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const items = list(input.items ?? [input]).slice(0, 10) as Input[];
      for (const item of items) await sql('INSERT INTO study_plan_items (user_id, day, title, material_id) VALUES (me(), $1, $2, $3)', [day(item.day), text(item.title, 'Rencana', 120), maybeId(item.materialId)]);
      return {};
    }),
  'plan.update': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      await sql(`UPDATE study_plan_items SET day = coalesce($2::date, day), title = coalesce($3, title), done_at = CASE WHEN $4::boolean IS NULL THEN done_at WHEN $4 THEN coalesce(done_at, now()) END WHERE id = $1`, [
        id(input.id, 'Rencana'), input.day === undefined ? null : day(input.day), input.title === undefined ? null : text(input.title, 'Rencana', 120), typeof input.done === 'boolean' ? input.done : null,
      ]);
      return {};
    }),
  'plan.remove': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      await sql('DELETE FROM study_plan_items WHERE id = $1', [id(input.id, 'Rencana')]);
      return {};
    }),

  'practice.check': (person: Person, input: Input): Promise<PracticeCheck> =>
    asServer(async (sql) => {
      await as(sql, person);
      const [q] = await practiceRows(sql, 'q.id = $1', [id(input.questionId, 'Soal')]);
      const given = list(input.answer).map(String);
      if (!q) throw new Refused('Soal ini sudah tidak ada.', 404);
      if (!isFilled(given)) throw new Refused('Isi jawabannya dulu.');
      return { ok: isRight(q.kind, q.answer, given), answer: q.answer, explanation: q.explanation, media: q.explanation_media };
    }),

  /** The result is counted from the answers again, so the browser cannot send its own score. */
  'practice.finish': (person: Person, input: Input) =>
    asServer(async (sql) => {
      await as(sql, person);
      const answers = new Map((list(input.answers) as Input[]).slice(0, 50).map((a) => [id(a.questionId, 'Soal'), list(a.answer).map(String)]));
      const rows = await practiceRows(sql, 'q.id = ANY($1::uuid[])', [[...answers.keys()]]);
      if (!rows.length) throw new Refused('Belum ada soal yang dijawab.');
      const correct = rows.filter((q) => isRight(q.kind, q.answer, answers.get(q.id))).length;
      await sql('INSERT INTO practice_attempts (user_id, topic_id, level, correct, total) VALUES ($1, $2, $3, $4, $5)', [person.id, id(input.topicId, 'Topik'), whole(input.level, 'Tingkat', 1, 3), correct, rows.length]);
      return { correct, total: rows.length };
    }),
};

export const studentViews = {
  'class.preview': (person: Person, input: Input) =>
    asServer(async (sql) => {
      const limit = await consumeRateLimit(`class_code:${person.uid}`, 40, 10 * 60_000);
      if (!limit.allowed) throw new Refused('Terlalu banyak mencoba kode. Tunggu beberapa menit, lalu coba lagi.', 429);
      const found = await preview(sql, person, input);
      return { found: found && !found.archived ? found : null };
    }),

  material: (person: Person, input: Input): Promise<MaterialDetail> =>
    asUser(person.id, async (sql) => {
      const m = await sql.one(
        `SELECT m.id, m.objectives, m.prerequisites, coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'blocks', s.blocks, 'read', r.section_id IS NOT NULL) ORDER BY s.position)
            FROM material_sections s LEFT JOIN material_reads r ON r.section_id = s.id AND r.user_id = me() WHERE s.material_id = m.id), '[]') AS sections
           FROM materials m WHERE m.id = $1 AND m.archived_at IS NULL AND (m.status = 'published' OR m.created_by = me() OR my_role() = 'admin')`,
        [id(input.id, 'Materi')],
      );
      if (!m) throw new Refused('Materi ini tidak ditemukan.', 404);
      return m as unknown as MaterialDetail;
    }),

  practice: (person: Person, input: Input): Promise<{ questions: Question[] }> =>
    asServer(async (sql) => {
      await as(sql, person);
      const topicId = id(input.topicId, 'Topik');
      const rows = await practiceRows(
        sql,
        `practice_level(q.level) = $2 AND (q.topic_id = $1 OR EXISTS (SELECT 1 FROM topics x WHERE x.id = $1 AND x.slug = 'latihan-campuran' AND x.module_id = t.module_id)) ORDER BY random() LIMIT 10`,
        [topicId, whole(input.level, 'Tingkat', 1, 3)],
      );
      return { questions: rows.map(({ id: qid, kind, intro, stem, options, media }) => ({ id: qid, kind, intro, stem, options, media })) };
    }),
};
