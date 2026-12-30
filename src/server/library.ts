import { asServer, type Sql } from './db';
import { id, list, pick, text, whole, type Input } from './input';
import { notify } from './classroom/notices';
import { Refused, type Person } from './session';

/** The shared question bank and the reading materials, as the admin sees them: everyone's, archived ones too. */
export interface LibraryQuestion {
  id: string;
  stem: string;
  kind: 'single' | 'multiple' | 'true_false' | 'short';
  level: number;
  topicId: string;
  topic: string;
  subject: string;
  scope: 'global' | 'school';
  usedFor: 'practice' | 'exam' | 'both';
  author: string | null;
  school: string | null;
  archived: boolean;
  /** Seconds a student should need. */
  seconds: number | null;
  cognitive: string;
  taxonomy: Record<string, unknown> | null;
  exams: number;
  answered: number;
  right: number;
  /** A teacher asks to share this question with everyone. */
  review: 'pending' | 'approved' | 'rejected' | 'withdrawn' | null;
  reviewer: string | null;
  updatedAt: string;
}
export interface LibraryMaterial {
  id: string;
  title: string;
  summary: string;
  topic: string;
  subject: string;
  author: string;
  minutes: number;
  position: number;
  status: 'draft' | 'published';
  sections: number;
  classes: number;
  readers: number;
  objectives: string[];
  taxonomy: Record<string, unknown> | null;
  updatedAt: string;
}

export const libraryQuestions = () =>
  asServer(async (sql) => ({
    questions: await sql<LibraryQuestion & Record<string, unknown>>(
      `SELECT q.id, q.stem, q.kind, q.level, q.topic_id AS "topicId", t.name AS topic, s.name AS subject, q.scope, q.used_for AS "usedFor", u.display_name AS author, k.name AS school,
              q.archived_at IS NOT NULL AS archived, q.seconds, q.cognitive_level AS cognitive, q.taxonomy, (SELECT count(DISTINCT exam_id)::int FROM exam_questions e WHERE e.question_id = q.id) AS exams,
              coalesce(m.n, 0) AS answered, coalesce(m.right, 0) AS right, r.status AS review, w.display_name AS reviewer, q.updated_at AS "updatedAt"
         FROM questions q JOIN topics t ON t.id = q.topic_id JOIN modules d ON d.id = t.module_id JOIN subjects s ON s.id = d.subject_id
         LEFT JOIN users u ON u.id = q.created_by LEFT JOIN schools k ON k.id = q.school_id
         LEFT JOIN (SELECT e.question_id, count(*)::int AS n, count(*) FILTER (WHERE a.is_correct)::int AS right FROM attempt_marks a JOIN exam_questions e ON e.id = a.exam_question_id GROUP BY 1) m ON m.question_id = q.id
         LEFT JOIN LATERAL (SELECT status, requested_by FROM question_reviews x WHERE x.question_id = q.id ORDER BY requested_at DESC LIMIT 1) r ON true LEFT JOIN users w ON w.id = r.requested_by
        ORDER BY q.archived_at IS NOT NULL, q.updated_at DESC`,
    ),
  }));

export const libraryMaterials = () =>
  asServer(async (sql) => ({
    materials: await sql<LibraryMaterial & Record<string, unknown>>(
      `SELECT m.id, m.title, m.summary, t.name AS topic, s.name AS subject, u.display_name AS author, m.minutes, m.position, m.status, m.objectives, m.taxonomy, m.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM material_sections x WHERE x.material_id = m.id) AS sections, (SELECT count(*)::int FROM class_materials c WHERE c.material_id = m.id) AS classes,
              (SELECT count(DISTINCT r.user_id)::int FROM material_reads r JOIN material_sections x ON x.id = r.section_id WHERE x.material_id = m.id) AS readers
         FROM materials m JOIN topics t ON t.id = m.topic_id JOIN modules d ON d.id = t.module_id JOIN subjects s ON s.id = d.subject_id JOIN users u ON u.id = m.created_by
        WHERE m.archived_at IS NULL ORDER BY m.position, m.title`,
    ),
  }));

const place = (value: unknown) => (value && typeof value === 'object' && Object.keys(value).length && JSON.stringify(value).length < 4000 ? JSON.stringify(value) : null);
const found = <T>(row: T | undefined, what: string): T => {
  if (!row) throw new Refused(`${what} tidak ditemukan. Mungkin sudah dihapus.`, 404);
  return row;
};
interface Done {
  target: string;
  type: 'question' | 'material';
  log: string;
  detail: Record<string, unknown>;
}
type Change = (sql: Sql, input: Input, person: Person) => Promise<Done>;

export const libraryChanges: Record<string, Change> = {
  async questionInfo(sql, input) {
    const target = id(input.id, 'Soal');
    const seconds = input.seconds ? whole(input.seconds, 'Waktu pengerjaan', 10, 1800) : null;
    const cognitive = input.cognitive ? pick(input.cognitive, ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'] as const, 'Tingkat berpikir') : '';
    found(await sql.one('UPDATE questions SET seconds = $2, cognitive_level = $3, taxonomy = $4, updated_at = now() WHERE id = $1 RETURNING id', [target, seconds, cognitive, place(input.taxonomy)]), 'Soal ini');
    return { target, type: 'question', log: 'update_question', detail: { fields: ['seconds', 'cognitiveLevel', 'taxonomy'] } };
  },
  async questionStatus(sql, input) {
    const target = id(input.id, 'Soal');
    const on = input.active === true;
    found(await sql.one('UPDATE questions SET archived_at = CASE WHEN $2 THEN NULL ELSE coalesce(archived_at, now()) END, updated_at = now() WHERE id = $1 RETURNING id', [target, on]), 'Soal ini');
    return { target, type: 'question', log: 'update_question', detail: { status: on ? 'active' : 'inactive' } };
  },
  /** The teacher hears the outcome; an approved question becomes everyone's. */
  async review(sql, input, person) {
    const target = id(input.id, 'Soal');
    const verdict = pick(input.verdict, ['approved', 'rejected'] as const, 'Keputusan');
    const note = text(input.note, 'Alasan', 300, verdict === 'approved');
    const row = await sql.one<{ requested_by: string }>(`UPDATE question_reviews SET status = $2::review_status, note = $3, reviewed_by = $4, reviewed_at = now() WHERE question_id = $1 AND status = 'pending' RETURNING requested_by`, [target, verdict, note, person.id]);
    if (!row) throw new Refused('Usulan ini sudah ditinjau atau ditarik gurunya.', 409);
    if (verdict === 'approved') await sql(`UPDATE questions SET scope = 'global', updated_at = now() WHERE id = $1`, [target]);
    await notify(sql, [row.requested_by], {
      kind: 'class',
      title: verdict === 'approved' ? 'Soalmu masuk bank bersama' : 'Soalmu belum masuk bank bersama',
      body: verdict === 'approved' ? 'Semua guru sekarang bisa memakainya.' : note,
      link: '/teacher/bank-soal',
      key: `review:${target}`,
    });
    return { target, type: 'question', log: verdict === 'approved' ? 'approve_question' : 'reject_question', detail: note ? { note } : {} };
  },
  async materialInfo(sql, input) {
    const target = id(input.id, 'Materi');
    const title = text(input.title, 'Judul', 160);
    const objectives = list(input.objectives).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
    found(
      await sql.one('UPDATE materials SET title = $2, summary = $3, minutes = $4, position = $5, objectives = $6, taxonomy = $7, updated_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING id', [
        target, title, text(input.summary, 'Ringkasan', 600, true), whole(input.minutes, 'Lama membaca', 1, 600), whole(input.position, 'Urutan', 0, 9999), JSON.stringify(objectives), place(input.taxonomy),
      ]),
      'Materi ini',
    );
    return { target, type: 'material', log: 'update_material', detail: { title } };
  },
  async materialStatus(sql, input) {
    const target = id(input.id, 'Materi');
    const status = pick(input.status, ['draft', 'published'] as const, 'Status');
    if (status === 'published' && !(await sql.one('SELECT 1 FROM material_sections WHERE material_id = $1 AND jsonb_array_length(blocks) > 0', [target]))) throw new Refused('Materi ini masih kosong. Tulis isinya dulu.');
    const row = found(await sql.one<{ title: string }>('UPDATE materials SET status = $2::publish_status, updated_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING title', [target, status]), 'Materi ini');
    return { target, type: 'material', log: 'update_material', detail: { title: row.title, status } };
  },
  async materialRemove(sql, input) {
    const target = id(input.id, 'Materi');
    const row = found(await sql.one<{ title: string }>('UPDATE materials SET archived_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING title', [target]), 'Materi ini');
    return { target, type: 'material', log: 'delete_material', detail: { title: row.title } };
  },
};
