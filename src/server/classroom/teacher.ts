import { WORD, knownCover } from '@/features/classroom/ui/covers';
import { randomInt } from 'crypto';
import type { BankQuestion, ClassDetail, ExamSetupQuestion, Student, StudentDetail, Submission } from '@/features/classroom/types';
import { asServer, asUser, type Sql } from '../db';
import { blocks, flag, id, list, maybeId, moment, pick, score, text, whole, address, type Input } from '../input';
import { Refused, type Person } from '../session';
import { notify, studentsOf } from './notices';
import { gradesOf, PHOTO } from './workspace';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = (size: number) => Array.from({ length: size }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const slug = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'topik';

export function staffOnly(person: Person): void {
  if (person.role === 'student') throw new Refused('Bagian ini hanya untuk guru.', 403);
}
async function teaches(sql: Sql, person: Person, classId: string): Promise<{ name: string }> {
  const row = await sql.one<{ name: string }>(
    `SELECT c.subject || ' ' || c.name AS name FROM classes c JOIN class_members m ON m.class_id = c.id WHERE c.id = $1 AND m.user_id = $2 AND m.role = 'teacher' AND m.left_at IS NULL`,
    [classId, person.id],
  );
  if (!row) throw new Refused('Kelas ini tidak ditemukan.', 404);
  return row;
}
const cover = (value: unknown) => (typeof value === 'string' && (value === WORD || knownCover(value) || /^\/api\/files\/content\/[a-zA-Z0-9_.-]+$/.test(value)) ? value : '');
const color = (value: unknown) => (typeof value === 'string' && /^(ungu|biru|merah|malam|kuning|#[0-9a-f]{6})$/i.test(value) ? value : '');

/** Uses the chosen topic, or makes the one the teacher typed. */
async function topicFor(sql: Sql, person: Person, input: Input): Promise<string> {
  const chosen = maybeId(input.topicId);
  if (chosen) return chosen;
  const t = (input.newTopic ?? {}) as Input;
  const [subject, module, name] = [text(t.subject, 'Mata pelajaran', 60), text(t.module, 'Bab', 80), text(t.name, 'Kompetensi', 160)];
  const s = await sql.one<{ id: string }>('INSERT INTO subjects (name, slug) VALUES ($1, $2) ON CONFLICT (slug) DO UPDATE SET slug = excluded.slug RETURNING id', [subject, slug(subject)]);
  const m = await sql.one<{ id: string }>('INSERT INTO modules (subject_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT (subject_id, slug) DO UPDATE SET slug = excluded.slug RETURNING id', [s!.id, module, slug(module)]);
  const row = await sql.one<{ id: string }>(
    `INSERT INTO topics (module_id, name, slug, code, description, created_by) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (module_id, slug) DO UPDATE SET archived_at = NULL RETURNING id`,
    [m!.id, name, slug(name), text(t.code, 'Kode TP', 30, true), text(t.description, 'Keterangan', 500, true), person.id],
  );
  return row!.id;
}

const KINDS = ['single', 'multiple', 'true_false', 'short'] as const;
/** Checks a question the same way for the form, for imports and for questions written inside an exam. */
function question(input: Input) {
  const kind = pick(input.kind ?? 'single', KINDS, 'Jenis soal');
  const options = kind === 'short' ? [] : (list(input.options) as Input[]).slice(0, 6).map((o, i) => ({
    key: 'ABCDEF'[i], text: text(o.text, `Pilihan ${'ABCDEF'[i]}`, 1000, true), ...(o.image ? { image: address(o.image, 'Gambar pilihan') } : {}),
  }));
  if (kind !== 'short' && (options.length < 2 || options.some((o) => !o.text && !o.image))) throw new Refused('Isi semua pilihan jawaban, paling sedikit dua.');
  const answer = list(input.answer).map((a) => String(a).trim()).filter(Boolean).slice(0, 10);
  if (!answer.length) throw new Refused('Tandai jawaban yang benar dulu.');
  if (kind !== 'short' && answer.some((a) => !options.some((o) => o.key === a))) throw new Refused('Jawaban yang benar harus salah satu pilihan.');
  return {
    kind, options, answer: kind === 'multiple' ? answer.sort() : kind === 'short' ? answer : answer.slice(0, 1), stem: text(input.stem, 'Pertanyaan', 5000), intro: text(input.intro, 'Teks kasus', 10_000, true),
    media: blocks(input.media, 'Media'), explanation: text(input.explanation, 'Pembahasan', 10_000, true), explanationMedia: blocks(input.explanationMedia, 'Media pembahasan'),
  };
}
async function saveQuestion(sql: Sql, person: Person, input: Input): Promise<string> {
  const q = question(input);
  const topicId = await topicFor(sql, person, input);
  const level = whole(input.level, 'Tingkat', 1, 7);
  const usedFor = pick(input.usedFor ?? 'both', ['practice', 'exam', 'both'] as const, 'Dipakai di');
  const own = maybeId(input.id);
  const values = [topicId, usedFor, q.kind, level, q.intro, q.stem, JSON.stringify(q.options), JSON.stringify(q.media)];
  const row = own
    ? await sql.one<{ id: string }>(
        `UPDATE questions SET topic_id = $1, used_for = $2, kind = $3, level = $4, intro = $5, stem = $6, options = $7, media = $8, updated_at = now() WHERE id = $9 AND archived_at IS NULL AND (created_by = $10 AND scope = 'school' OR $11) RETURNING id`,
        [...values, own, person.id, person.role === 'admin'],
      )
    : await sql.one<{ id: string }>(
        `INSERT INTO questions (topic_id, used_for, kind, level, intro, stem, options, media, created_by, scope, school_id, copied_from) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT school_id FROM school_teachers WHERE user_id = $9 AND left_at IS NULL LIMIT 1), $11) RETURNING id`,
        [...values, person.id, person.role === 'admin' ? 'global' : 'school', maybeId(input.copiedFrom)],
      );
  if (!row) throw new Refused('Soal ini bukan buatanmu. Pakai Salin dan ubah untuk membuat versimu sendiri.', 403);
  await sql(
    `INSERT INTO question_answers (question_id, answer, explanation, media) VALUES ($1, $2, $3, $4) ON CONFLICT (question_id) DO UPDATE SET answer = excluded.answer, explanation = excluded.explanation, media = excluded.media`,
    [row.id, JSON.stringify(q.answer), q.explanation, JSON.stringify(q.explanationMedia)],
  );
  return row.id;
}

async function saveMaterial(sql: Sql, person: Person, input: Input): Promise<string> {
  const topicId = await topicFor(sql, person, input);
  const sections = (list(input.sections) as Input[]).slice(0, 80).map((s, i) => ({ id: maybeId(s.id), title: text(s.title, 'Judul bagian', 160, true) || `Bagian ${i + 1}`, blocks: blocks(s.blocks, 'Bagian materi') }));
  const status = pick(input.status ?? 'draft', ['draft', 'published'] as const, 'Status');
  if (status === 'published' && !sections.some((s) => s.blocks.some((b) => !('text' in b) || b.text.trim()))) throw new Refused('Isi paling sedikit satu bagian sebelum materi dibagikan.');
  const board = input.cover && typeof input.cover === 'object' && JSON.stringify(input.cover).length < 4000 ? input.cover : null;
  const values = [
    topicId, text(input.title, 'Judul materi', 160), text(input.summary, 'Ringkasan', 600, true), JSON.stringify({ board, color: color(input.color) }), whole(input.minutes ?? 10, 'Lama membaca', 1, 600), status,
    JSON.stringify(list(input.objectives).map(String).slice(0, 20)), JSON.stringify(list(input.prerequisites).map(String).slice(0, 20)),
  ];
  const own = maybeId(input.id);
  const row = own
    ? await sql.one<{ id: string }>(
        `UPDATE materials SET topic_id = $1, title = $2, summary = $3, cover = $4, minutes = $5, status = $6, objectives = $7, prerequisites = $8, updated_at = now() WHERE id = $9 AND archived_at IS NULL AND (created_by = $10 OR $11) RETURNING id`,
        [...values, own, person.id, person.role === 'admin'],
      )
    : await sql.one<{ id: string }>(`INSERT INTO materials (topic_id, title, summary, cover, minutes, status, objectives, prerequisites, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, [...values, person.id]);
  if (!row) throw new Refused('Materi ini bukan buatanmu.', 403);
  // Sections keep their id when they are edited, so what students have read stays read.
  await sql('DELETE FROM material_sections WHERE material_id = $1 AND NOT id = ANY($2::uuid[])', [row.id, sections.flatMap((s) => (s.id ? [s.id] : []))]);
  for (const [i, s] of sections.entries()) {
    const kept = s.id && (await sql.one('UPDATE material_sections SET position = $3, title = $4, blocks = $5 WHERE id = $1 AND material_id = $2 RETURNING id', [s.id, row.id, i + 1, s.title, JSON.stringify(s.blocks)]));
    if (!kept) await sql('INSERT INTO material_sections (material_id, position, title, blocks) VALUES ($1, $2, $3, $4)', [row.id, i + 1, s.title, JSON.stringify(s.blocks)]);
  }
  return row.id;
}

async function ownExam(sql: Sql, person: Person, examId: unknown) {
  const row = await sql.one(
    `SELECT e.id, e.title, e.class_id, e.status, e.results_released_at, (SELECT count(*)::int FROM attempts a WHERE a.exam_id = e.id) AS attempts, (SELECT count(*)::int FROM exam_questions q WHERE q.exam_id = e.id) AS questions
       FROM exams e JOIN class_members m ON m.class_id = e.class_id AND m.user_id = $2 AND m.role = 'teacher' AND m.left_at IS NULL WHERE e.id = $1 FOR UPDATE OF e`,
    [id(examId, 'Ujian'), person.id],
  );
  if (!row) throw new Refused('Ujian ini tidak ditemukan.', 404);
  return row as { id: string; title: string; class_id: string; status: string; results_released_at: Date | null; attempts: number; questions: number };
}

async function fillExam(sql: Sql, person: Person, examId: string, mode: 'adaptive' | 'fixed', input: Input): Promise<void> {
  await sql('DELETE FROM exam_questions WHERE exam_id = $1', [examId]);
  const visible = `q.archived_at IS NULL AND (q.scope = 'global' OR q.created_by = $2 OR q.school_id IN (SELECT school_id FROM school_teachers WHERE user_id = $2 AND left_at IS NULL))`;
  const copy = (from: string) => `INSERT INTO exam_questions (exam_id, question_id, topic_id, position, level, kind, content)
    SELECT $1, q.id, q.topic_id, row_number() OVER (${from}), q.level, q.kind, jsonb_build_object('intro', q.intro, 'stem', q.stem, 'options', q.options, 'media', q.media)`;
  if (mode === 'adaptive') {
    const topics = list(input.topicIds).map((t) => id(t, 'Kompetensi')).slice(0, 20);
    if (!topics.length) throw new Refused('Pilih paling sedikit satu kompetensi.');
    await sql(`${copy('ORDER BY array_position($3::uuid[], q.topic_id), q.level, q.id')} FROM questions q WHERE ${visible} AND q.used_for <> 'practice' AND q.topic_id = ANY($3::uuid[])`, [examId, person.id, topics]);
    const short = await sql<{ name: string }>(
      `SELECT t.name FROM topics t WHERE t.id = ANY($2::uuid[]) AND (SELECT count(DISTINCT q.level) FROM exam_questions q WHERE q.exam_id = $1 AND q.topic_id = t.id) < 7`,
      [examId, topics],
    );
    if (short.length) throw new Refused(`Ujian adaptif butuh soal di ketujuh tingkat. Belum lengkap: ${short.map((s) => s.name).join(', ')}.`);
  } else {
    const items = (list(input.questions) as Input[]).slice(0, 200);
    if (!items.length) throw new Refused('Pilih atau tulis paling sedikit satu soal.');
    for (const [i, item] of items.entries()) {
      const from = maybeId(item.questionId);
      if (from) {
        const done = await sql.one(`${copy('')} FROM questions q WHERE ${visible} AND q.id = $3 RETURNING id`.replace('row_number() OVER ()', '$4::int'), [examId, person.id, from, i + 1]);
        if (!done) throw new Refused(`Soal nomor ${i + 1} sudah tidak ada di bank soal.`);
      } else {
        const q = question(item);
        const row = await sql.one<{ id: string }>(`INSERT INTO exam_questions (exam_id, topic_id, position, kind, content) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [
          examId, maybeId(item.topicId), i + 1, q.kind, JSON.stringify({ intro: q.intro, stem: q.stem, options: q.options, media: q.media }),
        ]);
        await sql('INSERT INTO exam_question_answers (exam_question_id, answer, explanation, media) VALUES ($1, $2, $3, $4)', [row!.id, JSON.stringify(q.answer), q.explanation, JSON.stringify(q.explanationMedia)]);
      }
    }
  }
  await sql(
    `INSERT INTO exam_question_answers (exam_question_id, answer, explanation, media) SELECT e.id, a.answer, a.explanation, a.media FROM exam_questions e JOIN question_answers a ON a.question_id = e.question_id WHERE e.exam_id = $1 ON CONFLICT DO NOTHING`,
    [examId],
  );
}

const server = <T>(work: (sql: Sql, person: Person, input: Input) => Promise<T>) => async (person: Person, input: Input) => {
  staffOnly(person);
  return asServer((sql) => work(sql, person, input));
};

export const teacherActions = {
  'class.save': server(async (sql, person, input) => {
    const [subject, name, shade] = [text(input.subject, 'Mata pelajaran', 60), text(input.name, 'Nama kelas', 60), JSON.stringify({ name: color(input.color), cover: cover(input.cover) })];
    if (input.id) {
      const classId = id(input.id, 'Kelas');
      await teaches(sql, person, classId);
      await sql('UPDATE classes SET subject = $2, name = $3, color = $4 WHERE id = $1', [classId, subject, name, shade]);
      return { classId };
    }
    for (let i = 0; i < 6; i++) {
      const row = await sql.one<{ id: string }>(
        `INSERT INTO classes (subject, name, color, join_code, school_id) VALUES ($1, $2, $3, $4, (SELECT school_id FROM school_teachers WHERE user_id = $5 AND left_at IS NULL LIMIT 1)) ON CONFLICT (join_code) DO NOTHING RETURNING id`,
        [subject, name, shade, newCode(8), person.id],
      );
      if (!row) continue;
      await sql(`INSERT INTO class_members (class_id, user_id, role) VALUES ($1, $2, 'teacher')`, [row.id, person.id]);
      return { classId: row.id };
    }
    throw new Refused('Kode kelas belum berhasil dibuat. Coba lagi.', 500);
  }),
  'class.archive': server(async (sql, person, input) => {
    const classId = id(input.classId, 'Kelas');
    await teaches(sql, person, classId);
    await sql('UPDATE classes SET archived_at = CASE WHEN $2 THEN coalesce(archived_at, now()) END WHERE id = $1', [classId, flag(input.archived)]);
    return {};
  }),
  'class.removeStudent': server(async (sql, person, input) => {
    const classId = id(input.classId, 'Kelas');
    const { name } = await teaches(sql, person, classId);
    const studentId = id(input.studentId, 'Siswa');
    await sql(`UPDATE class_members SET left_at = now() WHERE class_id = $1 AND user_id = $2 AND role = 'student'`, [classId, studentId]);
    await notify(sql, [studentId], { kind: 'class', title: 'Kamu dikeluarkan dari kelas', body: `Kamu tidak lagi terdaftar di ${name}. Tanya gurumu kalau ini keliru.`, link: '/kelas' });
    return {};
  }),
  'class.share': server(async (sql, person, input) => {
    const materialId = id(input.materialId, 'Materi');
    const wanted = new Set(list(input.classIds).map((c) => id(c, 'Kelas')));
    const mine = await sql<{ class_id: string }>(`SELECT class_id FROM class_members WHERE user_id = $1 AND role = 'teacher' AND left_at IS NULL`, [person.id]);
    const ready = await sql.one(`SELECT title FROM materials WHERE id = $1 AND archived_at IS NULL AND status = 'published'`, [materialId]);
    if (!ready) throw new Refused('Bagikan materi ini dulu, baru taruh di kelas.');
    for (const { class_id } of mine) {
      if (!wanted.has(class_id)) await sql('DELETE FROM class_materials WHERE class_id = $1 AND material_id = $2', [class_id, materialId]);
      else await sql('INSERT INTO class_materials (class_id, material_id, shared_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [class_id, materialId, person.id]);
    }
    return {};
  }),
  'class.materials': server(async (sql, person, input) => {
    const classId = id(input.classId, 'Kelas');
    await teaches(sql, person, classId);
    const ids = list(input.materialIds).map((m) => id(m, 'Materi'));
    await sql('DELETE FROM class_materials WHERE class_id = $1 AND NOT material_id = ANY($2::uuid[])', [classId, ids]);
    await sql(`INSERT INTO class_materials (class_id, material_id, shared_by) SELECT $1, m.id, $3 FROM materials m WHERE m.id = ANY($2::uuid[]) AND m.archived_at IS NULL AND m.status = 'published' ON CONFLICT DO NOTHING`, [classId, ids, person.id]);
    return {};
  }),

  'activity.save': server(async (sql, person, input) => {
    const classIds = list(input.classIds).map((c) => id(c, 'Kelas'));
    if (!classIds.length) throw new Refused('Pilih kelasnya dulu.');
    const kind = pick(input.kind, ['practice', 'reading', 'practicum', 'presentation', 'other'] as const, 'Jenis kegiatan');
    const values = [kind, text(input.title, 'Nama kegiatan', 120), text(input.note, 'Catatan', 500, true), kind === 'practice' ? id(input.topicId, 'Topik') : null, kind === 'reading' ? id(input.materialId, 'Materi') : null, kind === 'practice' ? whole(input.level ?? 1, 'Tingkat', 1, 3) : null, moment(input.at, 'Waktu')];
    for (const classId of classIds) {
      const { name } = await teaches(sql, person, classId);
      if (input.id) await sql('UPDATE class_activities SET kind = $3, title = $4, note = $5, topic_id = $6, material_id = $7, practice_level = $8, starts_at = $9 WHERE id = $1 AND class_id = $2', [id(input.id, 'Kegiatan'), classId, ...values]);
      else {
        await sql('INSERT INTO class_activities (class_id, created_by, kind, title, note, topic_id, material_id, practice_level, starts_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [classId, person.id, ...values]);
        await notify(sql, await studentsOf(sql, classId), { kind: 'class', title: kind === 'practice' ? 'Latihan dari gurumu' : 'Kegiatan baru', body: `${values[1]}, ${name}`, link: `/kelas/${classId}` });
      }
    }
    return {};
  }),
  'activity.move': server(async (sql, person, input) => {
    const row = await sql.one<{ class_id: string }>('SELECT class_id FROM class_activities WHERE id = $1', [id(input.id, 'Kegiatan')]);
    if (!row) throw new Refused('Kegiatan ini tidak ditemukan.', 404);
    await teaches(sql, person, row.class_id);
    await sql('UPDATE class_activities SET starts_at = $2 WHERE id = $1', [input.id, moment(input.at, 'Waktu')]);
    return {};
  }),
  'activity.remove': server(async (sql, person, input) => {
    const row = await sql.one<{ class_id: string }>('SELECT class_id FROM class_activities WHERE id = $1', [id(input.id, 'Kegiatan')]);
    if (row) await teaches(sql, person, row.class_id);
    await sql('UPDATE class_activities SET archived_at = now() WHERE id = $1', [input.id]);
    return {};
  }),

  'assignment.save': server(async (sql, person, input) => {
    const classIds = list(input.classIds).map((c) => id(c, 'Kelas'));
    if (!classIds.length) throw new Refused('Pilih kelasnya dulu.');
    const status = pick(input.status ?? 'published', ['draft', 'published'] as const, 'Status');
    const values = [text(input.title, 'Judul tugas', 160), text(input.instructions, 'Petunjuk', 20_000, true), JSON.stringify(blocks(input.media, 'Lampiran')), moment(input.dueAt, 'Tenggat', true), whole(input.maxScore ?? 100, 'Nilai penuh', 1, 1000), flag(input.allowLate), status];
    for (const classId of classIds) {
      const { name } = await teaches(sql, person, classId);
      if (input.id) {
        const high = await sql.one<{ top: number | null }>('SELECT max(g.score)::float8 AS top FROM grade_entries g JOIN submissions s ON s.id = g.submission_id WHERE s.assignment_id = $1', [id(input.id, 'Tugas')]);
        if ((high?.top ?? 0) > Number(values[4])) throw new Refused(`Sudah ada nilai ${high?.top}. Nilai penuh tidak bisa lebih kecil dari itu.`);
        await sql('UPDATE assignments SET title = $3, instructions = $4, media = $5, due_at = $6, max_score = $7, allow_late = $8, status = $9, updated_at = now() WHERE id = $1 AND class_id = $2', [input.id, classId, ...values]);
        continue;
      }
      const row = await sql.one<{ id: string }>('INSERT INTO assignments (class_id, created_by, title, instructions, media, due_at, max_score, allow_late, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id', [classId, person.id, ...values]);
      if (status === 'published') await notify(sql, await studentsOf(sql, classId), { kind: 'assignment', title: 'Tugas baru', body: `${values[0]}, ${name}`, link: `/kelas/${classId}?tugas=${row!.id}` });
    }
    return {};
  }),
  'assignment.remove': server(async (sql, person, input) => {
    const row = await sql.one<{ class_id: string }>('SELECT class_id FROM assignments WHERE id = $1', [id(input.id, 'Tugas')]);
    if (!row) throw new Refused('Tugas ini tidak ditemukan.', 404);
    await teaches(sql, person, row.class_id);
    // Hidden, never erased: the answers and grades of students stay in the database.
    await sql('UPDATE assignments SET archived_at = now() WHERE id = $1', [input.id]);
    return {};
  }),
  'assignment.remind': server(async (sql, person, input) => {
    const a = await sql.one('SELECT id, class_id, title FROM assignments WHERE id = $1', [id(input.id, 'Tugas')]);
    if (!a) throw new Refused('Tugas ini tidak ditemukan.', 404);
    await teaches(sql, person, a.class_id);
    const late = await sql<{ user_id: string }>(`SELECT m.user_id FROM class_members m WHERE m.class_id = $1 AND m.role = 'student' AND m.left_at IS NULL AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = $2 AND s.student_id = m.user_id)`, [a.class_id, a.id]);
    await notify(sql, late.map((l) => l.user_id), { kind: 'assignment', title: 'Pengingat dari gurumu', body: `Belum mengumpulkan: ${a.title}`, link: `/kelas/${a.class_id}?tugas=${a.id}`, key: `remind:${a.id}` });
    return { sent: late.length };
  }),

  'grade.submission': server(async (sql, person, input) => {
    const row = await sql.one(
      `SELECT s.id, s.student_id, a.id AS assignment_id, a.title, a.class_id, a.max_score::float8 AS max, EXISTS (SELECT 1 FROM grade_entries g WHERE g.submission_id = s.id) AS graded FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = $1`,
      [id(input.submissionId, 'Jawaban')],
    );
    if (!row) throw new Refused('Jawaban ini tidak ditemukan.', 404);
    await teaches(sql, person, row.class_id);
    const value = score(input.score, row.max);
    const reason = row.graded ? text(input.reason, 'Alasan mengubah nilai', 300) : null;
    await sql('INSERT INTO grade_entries (submission_id, score, max_score, note, reason, graded_by) VALUES ($1, $2, $3, $4, $5, $6)', [row.id, value, row.max, text(input.note, 'Catatan', 2000, true), reason, person.id]);
    await notify(sql, [row.student_id], { kind: 'grade', title: row.graded ? 'Nilaimu diperbarui' : 'Tugasmu sudah dinilai', body: `${row.title}: ${value} dari ${row.max}`, link: `/kelas/${row.class_id}?tugas=${row.assignment_id}` });
    return {};
  }),
  'grade.attempt': server(async (sql, person, input) => {
    const row = await sql.one(
      `SELECT a.id, a.student_id, e.id AS exam_id, e.title, e.class_id, e.mode, e.results_released_at FROM attempts a JOIN exams e ON e.id = a.exam_id WHERE a.id = $1 AND a.status <> 'in_progress'`,
      [id(input.attemptId, 'Pengerjaan')],
    );
    if (!row) throw new Refused('Pengerjaan ini tidak ditemukan.', 404);
    await teaches(sql, person, row.class_id);
    const percent = score(input.score, 100);
    const max = row.mode === 'adaptive' ? 120 : 100;
    await sql('INSERT INTO grade_entries (attempt_id, score, max_score, note, reason, graded_by) VALUES ($1, $2, $3, $4, $5, $6)', [row.id, Math.round(percent * max) / 100, max, text(input.note, 'Catatan', 2000, true), text(input.reason, 'Alasan mengubah nilai', 300), person.id]);
    if (row.results_released_at) await notify(sql, [row.student_id], { kind: 'grade', title: 'Nilai ujianmu diperbarui', body: `${row.title}: ${percent}`, link: `/ujian/${row.exam_id}` });
    return {};
  }),

  'topic.save': server(async (sql, person, input) => {
    if (!input.id) return { topicId: await topicFor(sql, person, { newTopic: input }) };
    const row = await sql.one('UPDATE topics SET name = $2, code = $3, description = $4 WHERE id = $1 AND (created_by = $5 OR $6) RETURNING id', [id(input.id, 'Kompetensi'), text(input.name, 'Kompetensi', 160), text(input.code, 'Kode TP', 30, true), text(input.description, 'Keterangan', 500, true), person.id, person.role === 'admin']);
    if (!row) throw new Refused('Kompetensi ini bukan buatanmu.', 403);
    return { topicId: row.id as string };
  }),

  'material.save': server(async (sql, person, input) => ({ materialId: await saveMaterial(sql, person, input) })),
  'material.remove': server(async (sql, person, input) => {
    const row = await sql.one('UPDATE materials SET archived_at = now() WHERE id = $1 AND (created_by = $2 OR $3) RETURNING id', [id(input.id, 'Materi'), person.id, person.role === 'admin']);
    if (!row) throw new Refused('Materi ini bukan buatanmu.', 403);
    return {};
  }),
  'material.import': server(async (sql, person, input) => {
    const items = (list(input.items) as Input[]).slice(0, 50);
    if (!items.length) throw new Refused('Berkasnya tidak berisi materi.');
    for (const item of items) await saveMaterial(sql, person, { ...item, id: undefined, status: 'draft' });
    return { added: items.length };
  }),

  'question.save': server(async (sql, person, input) => ({ questionId: await saveQuestion(sql, person, input) })),
  'question.import': server(async (sql, person, input) => {
    const items = (list(input.items) as Input[]).slice(0, 300);
    if (!items.length) throw new Refused('Berkasnya tidak berisi soal.');
    for (const [i, item] of items.entries()) {
      await saveQuestion(sql, person, { ...item, id: undefined }).catch((error) => {
        throw error instanceof Refused ? new Refused(`Soal nomor ${i + 1}: ${error.message}`) : error;
      });
    }
    return { added: items.length };
  }),
  'question.remove': server(async (sql, person, input) => {
    const row = await sql.one(`UPDATE questions SET archived_at = now() WHERE id = $1 AND (created_by = $2 AND scope = 'school' OR $3) RETURNING id`, [id(input.id, 'Soal'), person.id, person.role === 'admin']);
    if (!row) throw new Refused('Soal ini bukan buatanmu.', 403);
    return {};
  }),
  'question.propose': server(async (sql, person, input) => {
    const q = await sql.one(`SELECT id FROM questions WHERE id = $1 AND created_by = $2 AND scope = 'school' AND archived_at IS NULL`, [id(input.id, 'Soal'), person.id]);
    if (!q) throw new Refused('Hanya soal buatanmu yang bisa diajukan.', 403);
    if (flag(input.withdraw)) await sql(`UPDATE question_reviews SET status = 'withdrawn' WHERE question_id = $1 AND status = 'pending'`, [q.id]);
    else await sql('INSERT INTO question_reviews (question_id, requested_by) VALUES ($1, $2) ON CONFLICT DO NOTHING', [q.id, person.id]);
    return {};
  }),

  'exam.saveSetup': server(async (sql, person, input) => {
    const mode = pick(input.mode, ['adaptive', 'fixed'] as const, 'Jenis ujian');
    const classId = id(input.classId, 'Kelas');
    await teaches(sql, person, classId);
    const g = (input.guards ?? {}) as Input;
    const guards = JSON.stringify({ fullscreen: flag(g.fullscreen), maxLeaves: g.maxLeaves ? whole(g.maxLeaves, 'Batas keluar', 0, 20) : 0, blockCopy: flag(g.blockCopy), tools: flag(g.tools) });
    const [opens, closes] = [moment(input.opensAt, 'Waktu buka', true), moment(input.closesAt, 'Waktu tutup', true)];
    if (opens && closes && closes <= opens) throw new Refused('Waktu tutup harus setelah waktu buka.');
    const values = [classId, text(input.title, 'Judul ujian', 160), mode, opens, closes, whole(input.minutes, 'Lama ujian', 1, 600), whole(input.maxAttempts ?? 1, 'Kesempatan', 0, 20), flag(input.shuffle), guards];
    let examId = maybeId(input.id);
    if (examId) {
      const old = await ownExam(sql, person, examId);
      await sql('UPDATE exams SET class_id = $2, title = $3, mode = $4, opens_at = $5, closes_at = $6, duration_minutes = $7, max_attempts = $8, shuffle = $9, guards = $10, updated_at = now() WHERE id = $1', [examId, ...(old.attempts ? [old.class_id] : [classId]), ...values.slice(1)]);
      // Once someone has started, the questions stay as they are.
      if (!old.attempts) await fillExam(sql, person, examId, mode, input);
    } else {
      const row = await sql.one<{ id: string }>('INSERT INTO exams (class_id, title, mode, opens_at, closes_at, duration_minutes, max_attempts, shuffle, guards, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id', [...values, person.id]);
      examId = row!.id;
      await fillExam(sql, person, examId, mode, input);
      for (let i = 0; i < 6; i++) if (await sql.one('INSERT INTO exam_codes (exam_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code', [examId, newCode(6)])) break;
    }
    if (flag(input.open)) {
      const old = await ownExam(sql, person, examId);
      await sql(`UPDATE exams SET status = 'active' WHERE id = $1`, [examId]);
      if (old.status !== 'active') await notify(sql, await studentsOf(sql, old.class_id), { kind: 'exam', title: 'Ujian dijadwalkan', body: old.title, link: '/ujian', key: `exam:${examId}` });
    }
    return { examId };
  }),
  'exam.setStatus': server(async (sql, person, input) => {
    const exam = await ownExam(sql, person, input.id);
    const status = pick(input.status, ['active', 'closed'] as const, 'Status');
    if (status === 'active' && !exam.questions) throw new Refused('Ujian ini belum punya soal.');
    // Reopening after the closing time clears it, otherwise the exam would close again at once.
    await sql(`UPDATE exams SET status = $2::exam_status, closes_at = CASE WHEN $2::text = 'active' AND closes_at < now() THEN NULL WHEN $2::text = 'closed' AND opens_at < now() THEN least(closes_at, now()) ELSE closes_at END, opens_at = CASE WHEN $3::boolean THEN least(opens_at, now()) ELSE opens_at END, updated_at = now() WHERE id = $1`, [exam.id, status, flag(input.now)]);
    if (status === 'active' && exam.status === 'draft') await notify(sql, await studentsOf(sql, exam.class_id), { kind: 'exam', title: 'Ujian dijadwalkan', body: exam.title, link: '/ujian', key: `exam:${exam.id}` });
    return {};
  }),
  'exam.release': server(async (sql, person, input) => {
    const exam = await ownExam(sql, person, input.id);
    const release = input.released !== false;
    await sql('UPDATE exams SET results_released_at = CASE WHEN $2 THEN coalesce(results_released_at, now()) END WHERE id = $1', [exam.id, release]);
    if (release && !exam.results_released_at) {
      const done = await sql<{ student_id: string }>(`SELECT DISTINCT student_id FROM attempts WHERE exam_id = $1 AND status <> 'in_progress'`, [exam.id]);
      await notify(sql, done.map((d) => d.student_id), { kind: 'exam', title: 'Hasil ujian sudah dibuka', body: exam.title, link: `/ujian/${exam.id}`, key: `released:${exam.id}` });
    }
    return {};
  }),
  'exam.remove': server(async (sql, person, input) => {
    const exam = await ownExam(sql, person, input.id);
    if (exam.attempts) throw new Refused('Sudah ada siswa yang mengerjakan, jadi ujian ini tidak bisa dihapus. Tutup saja ujiannya.');
    await sql('DELETE FROM exams WHERE id = $1', [exam.id]);
    return {};
  }),

  'note.save': async (person: Person, input: Input) => {
    staffOnly(person);
    return asUser(person.id, async (sql) => {
      const studentId = id(input.studentId, 'Siswa');
      const body = text(input.body, 'Catatan', 4000, true);
      if (body) await sql('INSERT INTO student_notes (student_id, author_id, body) VALUES ($1, me(), $2) ON CONFLICT (student_id, author_id) DO UPDATE SET body = excluded.body, updated_at = now()', [studentId, body]);
      else await sql('DELETE FROM student_notes WHERE student_id = $1 AND author_id = me()', [studentId]);
      return {};
    });
  },
};

const PERCENT = (column: string, row: string) => `(SELECT round(g.score / g.max_score * 100)::int FROM grade_entries g WHERE g.${column} = ${row} ORDER BY g.revision DESC LIMIT 1)`;
const reader = <T>(work: (sql: Sql, input: Input) => Promise<T>) => async (person: Person, input: Input) => {
  staffOnly(person);
  return asUser(person.id, (sql) => work(sql, input));
};
export const teacherViews = {
  class: reader(async (sql, input): Promise<ClassDetail> => {
    const classId = id(input.id, 'Kelas');
    if (!(await sql.one(`SELECT 1 FROM classes WHERE id = $1 AND in_class(id, 'teacher')`, [classId]))) throw new Refused('Kelas ini tidak ditemukan.', 404);
    const students = await sql(`SELECT u.id, u.display_name AS name, u.email, ${PHOTO('u')} AS photo, m.joined_at AS "joinedAt" FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = $1 AND m.role = 'student' AND m.left_at IS NULL ORDER BY u.display_name`, [classId]);
    const submissions = await sql(`SELECT s.assignment_id AS "assignmentId", s.student_id AS "studentId", s.is_late AS late, ${PERCENT('submission_id', 's.id')} AS percent FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE a.class_id = $1 AND a.archived_at IS NULL`, [classId]);
    const examGrades = await sql(`SELECT DISTINCT ON (a.exam_id, a.student_id) a.exam_id AS "examId", a.student_id AS "studentId", ${PERCENT('attempt_id', 'a.id')} AS percent FROM attempts a JOIN exams e ON e.id = a.exam_id WHERE e.class_id = $1 AND a.status <> 'in_progress' ORDER BY a.exam_id, a.student_id, a.number DESC`, [classId]);
    return { students, submissions, examGrades } as unknown as ClassDetail;
  }),
  submissions: reader(async (sql, input): Promise<{ submissions: Submission[]; students: Student[] }> => {
    const a = await sql.one<{ class_id: string }>(`SELECT class_id FROM assignments WHERE id = $1 AND in_class(class_id, 'teacher')`, [id(input.id, 'Tugas')]);
    if (!a) throw new Refused('Tugas ini tidak ditemukan.', 404);
    const submissions = await sql(`SELECT s.id, s.student_id AS "studentId", s.body, s.links, s.is_late AS late, CASE WHEN s.submitted_at_known THEN s.submitted_at END AS at, ${gradesOf('submission_id', 's.id')} AS grades FROM submissions s WHERE s.assignment_id = $1 ORDER BY s.submitted_at`, [input.id]);
    // Someone who has left the class still shows up when there is work from them.
    const students = await sql(
      `SELECT u.id, u.display_name AS name, u.email, ${PHOTO('u')} AS photo, m.joined_at AS "joinedAt" FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = $1 AND m.role = 'student' AND (m.left_at IS NULL OR u.id = ANY($2::uuid[]))
       UNION SELECT u.id, u.display_name, u.email, ${PHOTO('u')}, now() FROM users u WHERE u.id = ANY($2::uuid[]) AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = $1 AND m.user_id = u.id) ORDER BY 2`,
      [a.class_id, submissions.map((s) => s.studentId)],
    );
    return { submissions, students } as unknown as { submissions: Submission[]; students: Student[] };
  }),
  bank: reader(async (sql): Promise<{ questions: BankQuestion[] }> => ({
    questions: (await sql(
      `SELECT q.id, q.topic_id AS "topicId", q.kind, q.level, q.scope, q.used_for AS "usedFor", q.created_by IS NOT DISTINCT FROM me() AS mine, coalesce(u.display_name, 'AKURAT') AS author, q.intro, q.stem, q.options, q.media, a.answer, a.explanation, a.media AS "explanationMedia",
              r.status AS review, coalesce(r.note, '') AS "reviewNote", q.updated_at AS "updatedAt", (SELECT count(*)::int FROM exam_questions e WHERE e.question_id = q.id) AS used
         FROM questions q JOIN question_answers a ON a.question_id = q.id LEFT JOIN users u ON u.id = q.created_by LEFT JOIN LATERAL (SELECT * FROM question_reviews x WHERE x.question_id = q.id ORDER BY x.requested_at DESC LIMIT 1) r ON true
        WHERE q.archived_at IS NULL ORDER BY q.level, q.created_at`,
    )) as unknown as BankQuestion[],
  })),
  examSetup: reader(async (sql, input): Promise<{ questions: ExamSetupQuestion[] }> => {
    const rows = await sql(
      `SELECT q.id, q.question_id AS "questionId", q.topic_id AS "topicId", q.kind, q.content, k.answer, k.explanation, k.media AS "explanationMedia" FROM exam_questions q JOIN exam_question_answers k ON k.exam_question_id = q.id WHERE q.exam_id = $1 ORDER BY q.position`,
      [id(input.id, 'Ujian')],
    );
    return { questions: rows.map(({ content, ...r }) => ({ intro: '', media: [], options: [], ...content, ...r })) as unknown as ExamSetupQuestion[] };
  }),
  student: reader(async (sql, input): Promise<StudentDetail> => {
    const studentId = id(input.id, 'Siswa');
    if (!(await sql.one('SELECT 1 WHERE teaches($1)', [studentId]))) throw new Refused('Siswa ini tidak ada di kelasmu.', 404);
    const student = await sql.one(`SELECT u.id, u.display_name AS name, u.email, ${PHOTO('u')} AS photo, u.created_at AS "joinedAt", u.profile - 'stats' AS profile FROM users u WHERE u.id = $1`, [studentId]);
    const notes = await sql<{ body: string; old: boolean }>('SELECT body, author_id IS NULL AS old FROM student_notes WHERE student_id = $1', [studentId]);
    const grades = await sql(
      `SELECT 'assignment' AS kind, a.id, ${PERCENT('submission_id', 's.id')} AS percent, s.submitted_at AS at FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.student_id = $1 AND EXISTS (SELECT 1 FROM grade_entries g WHERE g.submission_id = s.id)
       UNION ALL SELECT 'exam', a.exam_id, ${PERCENT('attempt_id', 'a.id')}, a.finished_at FROM attempts a WHERE a.student_id = $1 AND a.status <> 'in_progress' ORDER BY at DESC`,
      [studentId],
    );
    // Reading and practice belong to the student; the teacher of the class sees the outcome only.
    const own = await asServer(async (server) => ({
      read: await server(`SELECT s.material_id AS "materialId", count(*)::int AS read FROM material_reads r JOIN material_sections s ON s.id = r.section_id WHERE r.user_id = $1 GROUP BY 1`, [studentId]),
      practice: await server(`SELECT topic_id AS "topicId", level, round(correct * 100.0 / total)::int AS percent, finished_at AS at FROM practice_attempts WHERE user_id = $1 ORDER BY finished_at DESC LIMIT 60`, [studentId]),
    }));
    return { student, note: notes.find((n) => !n.old)?.body ?? '', oldNote: notes.find((n) => n.old)?.body ?? '', grades, ...own } as unknown as StudentDetail;
  }),
};
