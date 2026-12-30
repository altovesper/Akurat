-- Copies the classroom collections from `documents` into the new tables. `documents` is only read.
-- Safe to run again: rows that were already copied are skipped.
BEGIN;

CREATE FUNCTION pg_temp.ts(v jsonb) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(v) = 'object' AND v ? 'seconds'  THEN to_timestamp((v->>'seconds')::numeric)
    WHEN jsonb_typeof(v) = 'object' AND v ? '_seconds' THEN to_timestamp((v->>'_seconds')::numeric)
    WHEN jsonb_typeof(v) = 'string' AND v #>> '{}' ~ '^[0-9]{4}-' THEN (v #>> '{}')::timestamptz
  END $$;
CREATE FUNCTION pg_temp.slug(v text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $$ SELECT trim(both '-' from regexp_replace(lower(trim(v)), '[^a-z0-9]+', '-', 'g')) $$;
CREATE FUNCTION pg_temp.opts(v jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS
  $$ SELECT coalesce(jsonb_agg(jsonb_build_object('key', key, 'text', value) ORDER BY key), '[]') FROM jsonb_each_text(v) WHERE value <> '' $$;
CREATE TEMP TABLE doc AS SELECT collection AS c, id, data AS d, created_at AS row_at FROM documents;
-- Signing in once left an empty row for people who only take the official exam. They have no classroom account,
-- so that row and what they were told about their exam stay in `documents`.
UPDATE doc x SET c = 'exam_only_users' WHERE c = 'users' AND NOT d ? 'email' AND NOT d ? 'role' AND EXISTS (SELECT 1 FROM documents e WHERE e.collection = 'exam_users' AND e.id = x.id);
UPDATE doc x SET c = 'exam_only_notifications' WHERE c = 'notifications' AND EXISTS (SELECT 1 FROM documents e WHERE e.collection = 'exam_users' AND e.id = x.d->>'userId')
   AND NOT EXISTS (SELECT 1 FROM doc u WHERE u.c = 'users' AND u.id = x.d->>'userId');
-- Sessions without a class exam belong to the old official exam. They stay in `documents`.
UPDATE doc SET c = 'official_sessions' WHERE c = 'exam_sessions' AND NOT d ? 'examScheduleId';
-- Work that points at a deleted exam or class gets an archived one, so its grades stay readable.
INSERT INTO doc
SELECT 'exam_schedules', d->>'examScheduleId', jsonb_build_object('title', 'Ujian yang sudah dihapus', 'classId', min(d->>'classId'), 'teacherId', min(d->>'teacherId'),
       'status', 'closed', 'examType', 'tp', 'examToken', 'HAPUS' || upper(left(md5(d->>'examScheduleId'), 5)), 'durationMinutes', max((d->>'durationMinutes')::int), 'maxAttempts', 1,
       'domainIds', (SELECT jsonb_agg(DISTINCT r->>'domainId') FROM jsonb_array_elements(jsonb_path_query_array(jsonb_agg(d->'domainResponses'), '$[*][*]')) r)), min(row_at)
  FROM doc s WHERE c = 'exam_sessions' AND NOT EXISTS (SELECT 1 FROM doc e WHERE e.c = 'exam_schedules' AND e.id = s.d->>'examScheduleId') GROUP BY d->>'examScheduleId';
INSERT INTO doc
SELECT 'classes', d->>'classId', jsonb_build_object('name', 'Kelas yang sudah dihapus', 'subject', 'Kimia', 'teacherId', min(d->>'teacherId'), 'status', 'archived',
       'joinCode', 'HAPUS' || upper(left(md5(d->>'classId'), 5)), 'studentIds', '[]'::jsonb), min(row_at)
  FROM doc x WHERE c IN ('assignments', 'exam_schedules') AND NOT EXISTS (SELECT 1 FROM doc k WHERE k.c = 'classes' AND k.id = x.d->>'classId') GROUP BY d->>'classId';
-- Learning goals had no module, and questions repeated their name. Both now use the goal's own name and code.
UPDATE doc t SET d = d || jsonb_build_object('module', coalesce((SELECT nullif(min(q.d->>'module'), 'custom') FROM doc q WHERE q.c = 'exam_questions' AND q.d->>'domainId' = t.id), 'lainnya'),
  'name', CASE WHEN EXISTS (SELECT 1 FROM doc o WHERE o.c = t.c AND o.id < t.id AND pg_temp.slug(o.d->>'name') = pg_temp.slug(t.d->>'name')) THEN format('%s (%s)', d->>'name', d->>'code') ELSE d->>'name' END)
 WHERE c = 'tp_definitions';
UPDATE doc q SET d = q.d || jsonb_build_object('module', t.d->>'module', 'domainName', t.d->>'name') FROM doc t WHERE q.c = 'exam_questions' AND t.c = 'tp_definitions' AND t.id = q.d->>'domainId';
CREATE INDEX ON doc (c, id);
ANALYZE doc;
CREATE TEMP TABLE levels (old text PRIMARY KEY, level smallint);
INSERT INTO levels VALUES ('sangat_mudah',1),('mudah',2),('sedang_a',3),('anchor',4),('sedang_b',5),('sukar',6),('sangat_sukar',7),
  ('K4',1),('K2',2),('K5',3),('K1',4),('K6',5),('K3',6),('K7',7),('easy',2),('moderate',4),('hard',6);

INSERT INTO users (auth_uid, email, display_name, role, google_photo_url, is_active, preferences, profile, created_at, last_login_at)
SELECT id, d->>'email', coalesce(nullif(d->>'displayName', ''), split_part(d->>'email', '@', 1)), (d->>'role')::user_role, d->>'photoURL',
       coalesce((d->>'isActive')::boolean, true), coalesce(d->'settings', '{}') || jsonb_strip_nulls(jsonb_build_object('practiceIntroSeen', d->'latihanIntroSeen')),
       coalesce(d->'profile', '{}') || jsonb_strip_nulls(jsonb_build_object('stats', d->'stats')), coalesce(pg_temp.ts(d->'createdAt'), row_at), pg_temp.ts(d->'lastLoginAt')
  FROM doc WHERE c = 'users' ON CONFLICT DO NOTHING;

INSERT INTO student_notes (student_id, body)
SELECT u.id, d->>'teacherNotes' FROM doc JOIN users u ON u.auth_uid = doc.id
 WHERE c = 'users' AND trim(coalesce(d->>'teacherNotes', '')) <> '' AND NOT EXISTS (SELECT 1 FROM student_notes n WHERE n.student_id = u.id AND n.author_id IS NULL);

-- Topics: every spelling of the same name lands on one row.
INSERT INTO subjects (name, slug)
SELECT DISTINCT ON (pg_temp.slug(s)) s, pg_temp.slug(s) FROM (
  SELECT d->>'subject' s FROM doc WHERE c IN ('classes', 'tp_definitions') UNION ALL SELECT 'Kimia') x
 WHERE s <> '' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE topic_src AS
  SELECT coalesce(d->>'subject', 'Kimia') AS subject, d->>'module' AS module, d->>'name' AS name, coalesce((d->>'order')::int, 0) AS pos, 1 AS rank FROM doc WHERE c = 'tp_definitions'
  UNION ALL SELECT 'Kimia', d->>'module', d->>'domainName', 50, 2 FROM doc WHERE c = 'exam_questions'
  UNION ALL SELECT 'Kimia', d->>'topic', initcap(left(replace(d->>'subtopic', '-', ' '), 1)) || substr(replace(d->>'subtopic', '-', ' '), 2), 60, 3 FROM doc WHERE c = 'question_bank'
  UNION ALL SELECT 'Kimia', d->>'topic', coalesce(nullif(initcap(left(replace(d->>'subtopic', '-', ' '), 1)) || substr(replace(d->>'subtopic', '-', ' '), 2), ''), d->>'title'), 70, 4 FROM doc WHERE c = 'materials';
INSERT INTO modules (subject_id, name, slug)
SELECT DISTINCT ON (s.id, pg_temp.slug(t.module)) s.id, initcap(left(replace(t.module, '-', ' '), 1)) || substr(replace(t.module, '-', ' '), 2), pg_temp.slug(t.module)
  FROM topic_src t JOIN subjects s ON s.slug = pg_temp.slug(t.subject) WHERE t.module <> '' ON CONFLICT DO NOTHING;
INSERT INTO topics (module_id, name, slug, position)
SELECT DISTINCT ON (m.id, pg_temp.slug(t.name)) m.id, t.name, pg_temp.slug(t.name), t.pos
  FROM topic_src t JOIN subjects s ON s.slug = pg_temp.slug(t.subject) JOIN modules m ON m.subject_id = s.id AND m.slug = pg_temp.slug(t.module)
 WHERE t.name <> '' ORDER BY m.id, pg_temp.slug(t.name), t.rank ON CONFLICT DO NOTHING;
UPDATE topics x SET legacy_id = doc.id, code = coalesce(d->>'code', ''), description = coalesce(d->>'description', ''), is_shared = d->>'scope' IS DISTINCT FROM 'private',
       created_by = (SELECT id FROM users WHERE auth_uid = d->>'ownerId')
  FROM doc JOIN modules m ON m.slug = pg_temp.slug(d->>'module') WHERE c = 'tp_definitions' AND x.module_id = m.id AND x.slug = pg_temp.slug(d->>'name');
CREATE TEMP VIEW topic_at AS SELECT t.id, t.slug AS topic, m.slug AS module FROM topics t JOIN modules m ON m.id = t.module_id;

-- Materials, split at the level-two headings.
INSERT INTO materials (topic_id, created_by, title, summary, minutes, objectives, prerequisites, position, status, legacy_id, created_at, updated_at)
SELECT t.id, coalesce(u.id, (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1)), d->>'title', coalesce(d->>'description', ''),
       greatest(coalesce((d->>'estimatedTime')::numeric::int, 10), 1), coalesce(d->'learningObjectives', '[]'), coalesce(d->'prerequisites', '[]'), coalesce((d->>'order')::int, 0), (d->>'status')::publish_status, doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at), coalesce(pg_temp.ts(d->'updatedAt'), row_at)
  FROM doc JOIN topic_at t ON t.module = pg_temp.slug(d->>'topic') AND t.topic = pg_temp.slug(coalesce(nullif(d->>'subtopic', ''), d->>'title'))
  LEFT JOIN users u ON u.auth_uid = coalesce(d->>'createdByUid', d->>'createdBy')
 WHERE c = 'materials' ON CONFLICT DO NOTHING;
INSERT INTO material_sections (material_id, position, title, blocks)
SELECT m.id, p.n, coalesce(nullif(trim(ltrim(split_part(p.txt, E'\n', 1), '# ')), ''), 'Bagian ' || p.n), jsonb_build_array(jsonb_build_object('type', 'markdown', 'text', p.txt))
  FROM materials m JOIN doc ON c = 'materials' AND doc.id = m.legacy_id,
       LATERAL regexp_split_to_table(coalesce(d->>'content', ''), E'\n(?=## )') WITH ORDINALITY AS p(txt, n)
 WHERE NOT EXISTS (SELECT 1 FROM material_sections x WHERE x.material_id = m.id);
INSERT INTO material_reads (user_id, section_id, read_at)
SELECT u.id, s.id, u.created_at FROM doc JOIN users u ON u.auth_uid = doc.id, jsonb_array_elements_text(coalesce(d->'completedMaterials', '[]')) x(mid)
  JOIN materials m ON m.legacy_id = x.mid JOIN material_sections s ON s.material_id = m.id
 WHERE c = 'users' ON CONFLICT DO NOTHING;

-- Practice results lived inside the user row, one per level, for a whole module.
-- The first version of the app only had one module and kept them in `lastQuiz_<level>`.
UPDATE doc SET d = d || jsonb_build_object('topicProgress', jsonb_build_object('stoikiometri', (
  SELECT jsonb_object_agg(substr(k, 10), v) FROM jsonb_each(d) x(k, v) WHERE k LIKE 'lastQuiz\_%' AND jsonb_typeof(v) = 'object')))
 WHERE c = 'users' AND NOT d ? 'topicProgress' AND EXISTS (SELECT 1 FROM jsonb_each(d) x(k, v) WHERE k LIKE 'lastQuiz\_%' AND jsonb_typeof(v) = 'object');
INSERT INTO topics (module_id, name, slug, position)
SELECT DISTINCT m.id, 'Latihan campuran', 'latihan-campuran', 90 FROM doc, jsonb_object_keys(coalesce(d->'topicProgress', '{}')) x(k) JOIN modules m ON m.slug = pg_temp.slug(x.k)
 WHERE c = 'users' ON CONFLICT DO NOTHING;
-- The old page could count one answer twice and store 11 of 10, so the result is capped at the total.
INSERT INTO practice_attempts (user_id, topic_id, level, correct, total, finished_at)
SELECT u.id, t.id, CASE y.k WHEN 'easy' THEN 1 WHEN 'moderate' THEN 2 ELSE 3 END, least((y.v->>'correct')::int, (y.v->>'total')::int), (y.v->>'total')::int, coalesce(pg_temp.ts(y.v->'completedAt'), u.created_at)
  FROM doc JOIN users u ON u.auth_uid = doc.id, jsonb_each(coalesce(d->'topicProgress', '{}')) x(k, v), jsonb_each(x.v) y(k, v), topic_at t
 WHERE c = 'users' AND t.module = pg_temp.slug(x.k) AND t.topic = 'latihan-campuran' AND (y.v->>'total')::int > 0
   AND NOT EXISTS (SELECT 1 FROM practice_attempts p WHERE p.user_id = u.id);

INSERT INTO classes (subject, name, join_code, legacy_id, created_at, archived_at)
SELECT coalesce(d->>'subject', ''), d->>'name', upper(d->>'joinCode'), id, coalesce(pg_temp.ts(d->'createdAt'), row_at),
       CASE WHEN d->>'status' = 'archived' THEN now() END FROM doc WHERE c = 'classes' ON CONFLICT DO NOTHING;
INSERT INTO class_members (class_id, user_id, role, joined_at)
SELECT k.id, u.id, 'teacher'::class_role, k.created_at FROM doc JOIN classes k ON k.legacy_id = doc.id JOIN users u ON u.auth_uid = d->>'teacherId' WHERE c = 'classes'
UNION ALL
SELECT k.id, u.id, 'student'::class_role, k.created_at FROM doc JOIN classes k ON k.legacy_id = doc.id, jsonb_array_elements_text(coalesce(d->'studentIds', '[]')) x(uid)
  JOIN users u ON u.auth_uid = x.uid WHERE c = 'classes' ON CONFLICT DO NOTHING;
INSERT INTO class_materials (class_id, material_id, shared_by)
SELECT k.id, m.id, u.id FROM doc JOIN classes k ON k.legacy_id = doc.id JOIN users u ON u.auth_uid = d->>'teacherId',
       jsonb_array_elements_text(coalesce(d->'materialIds', '[]')) x(mid) JOIN materials m ON m.legacy_id = x.mid WHERE c = 'classes' ON CONFLICT DO NOTHING;

-- Two question stores become one. Practice and exam use stay apart, as they are today.
INSERT INTO questions (topic_id, scope, used_for, created_by, level, stem, options, seconds, legacy_id, created_at, archived_at)
SELECT t.id, 'global', 'practice', u.id, l.level, d->>'stem', pg_temp.opts(d->'options'), nullif((d->>'baseTime')::int, 0), 'question_bank/' || doc.id,
       coalesce(pg_temp.ts(d->'createdAt'), row_at), CASE WHEN d->>'status' = 'inactive' THEN now() END
  FROM doc JOIN topic_at t ON t.module = pg_temp.slug(d->>'topic') AND t.topic = pg_temp.slug(d->>'subtopic') JOIN levels l ON l.old = d->>'difficulty'
  LEFT JOIN users u ON u.auth_uid = d->>'createdBy' WHERE c = 'question_bank' ON CONFLICT DO NOTHING;
INSERT INTO questions (topic_id, scope, used_for, created_by, level, stem, options, cognitive_level, legacy_id, created_at, archived_at)
SELECT t.id, CASE WHEN d->>'visibility' = 'private' OR (d->>'visibility' = 'global' AND d->>'approvalStatus' = 'pending') THEN 'school' ELSE 'global' END::question_scope,
       'exam', u.id, l.level, d->>'stem', pg_temp.opts(d->'options'), coalesce(d->>'cognitiveLevel', ''), 'exam_questions/' || doc.id,
       coalesce(pg_temp.ts(d->'createdAt'), row_at), CASE WHEN d->>'status' = 'inactive' THEN now() END
  FROM doc JOIN topic_at t ON t.module = pg_temp.slug(d->>'module') AND t.topic = pg_temp.slug(d->>'domainName') JOIN levels l ON l.old = d->>'tierPath'
  LEFT JOIN users u ON u.auth_uid = coalesce(d->>'ownerId', d->>'createdBy') WHERE c = 'exam_questions' ON CONFLICT DO NOTHING;
UPDATE classes k SET taxonomy = d->'taxonomy' FROM doc WHERE c = 'classes' AND k.legacy_id = doc.id AND jsonb_typeof(d->'taxonomy') = 'object';
UPDATE materials k SET taxonomy = d->'taxonomy' FROM doc WHERE c = 'materials' AND k.legacy_id = doc.id AND jsonb_typeof(d->'taxonomy') = 'object';
UPDATE questions k SET taxonomy = d->'taxonomy' FROM doc WHERE c IN ('question_bank', 'exam_questions') AND k.legacy_id = c || '/' || doc.id AND jsonb_typeof(d->'taxonomy') = 'object';
INSERT INTO question_answers (question_id, answer, explanation, misconceptions)
SELECT q.id, jsonb_build_array(d->'correctAnswer'), coalesce(d->>'explanation', ''), coalesce(d->'misconceptions', '{}')
  FROM doc JOIN questions q ON q.legacy_id = c || '/' || doc.id WHERE c IN ('question_bank', 'exam_questions') ON CONFLICT DO NOTHING;
INSERT INTO question_reviews (question_id, requested_by)
SELECT q.id, q.created_by FROM doc JOIN questions q ON q.legacy_id = 'exam_questions/' || doc.id
 WHERE c = 'exam_questions' AND d->>'visibility' = 'global' AND d->>'approvalStatus' = 'pending' ON CONFLICT DO NOTHING;

INSERT INTO assignments (class_id, created_by, title, instructions, due_at, max_score, allow_late, status, legacy_id, created_at, updated_at)
SELECT k.id, u.id, d->>'title', coalesce(d->>'description', ''), pg_temp.ts(d->'dueDate'), coalesce((d->>'maxScore')::numeric, 100), coalesce((d->>'allowLate')::boolean, false),
       CASE WHEN d->>'status' = 'draft' THEN 'draft' ELSE 'published' END::publish_status, doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at), coalesce(pg_temp.ts(d->'updatedAt'), row_at)
  FROM doc JOIN classes k ON k.legacy_id = d->>'classId' JOIN users u ON u.auth_uid = d->>'teacherId' WHERE c = 'assignments' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE subs AS
  SELECT a.id AS assignment_id, a.max_score, a.updated_at, u.id AS student_id, x.v FROM doc JOIN assignments a ON a.legacy_id = doc.id,
         jsonb_each(coalesce(d->'submissions', '{}')) x(uid, v) JOIN users u ON u.auth_uid = x.uid WHERE c = 'assignments';
-- The old server lost most submission times. Those rows get the assignment's last change and are marked as unknown.
INSERT INTO submissions (assignment_id, student_id, body, links, is_late, submitted_at, submitted_at_known)
SELECT assignment_id, student_id, coalesce(v->>'text', ''), coalesce(v->'links', '[]'), coalesce((v->>'isLate')::boolean, false),
       coalesce(pg_temp.ts(v->'submittedAt'), updated_at), pg_temp.ts(v->'submittedAt') IS NOT NULL FROM subs ON CONFLICT DO NOTHING;
INSERT INTO grade_entries (submission_id, score, max_score, note, graded_by, created_at)
SELECT s.id, least((v->>'grade')::numeric, max_score), max_score, coalesce(v->>'gradeNote', ''), g.id, coalesce(pg_temp.ts(v->'gradedAt'), subs.updated_at)
  FROM subs JOIN submissions s USING (assignment_id, student_id) LEFT JOIN users g ON g.auth_uid = v->>'gradedBy'
 WHERE jsonb_typeof(v->'grade') = 'number' AND NOT EXISTS (SELECT 1 FROM grade_entries e WHERE e.submission_id = s.id);

INSERT INTO exams (class_id, created_by, title, mode, opens_at, closes_at, duration_minutes, max_attempts, shuffle, status, results_released_at, legacy_id, created_at)
SELECT k.id, u.id, d->>'title', CASE WHEN coalesce(d->>'examType', 'tp') = 'tp' THEN 'adaptive' ELSE 'fixed' END::exam_mode, pg_temp.ts(d->'scheduledAt'), pg_temp.ts(d->'closesAt'),
       coalesce((d->>'durationMinutes')::int, 50), coalesce((d->>'maxAttempts')::int, 1), coalesce((d->>'shuffleQuestions')::boolean, false), (d->>'status')::exam_status,
       now(), doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at)
  FROM doc JOIN classes k ON k.legacy_id = d->>'classId' JOIN users u ON u.auth_uid = d->>'teacherId' WHERE c = 'exam_schedules' ON CONFLICT DO NOTHING;
INSERT INTO exam_codes (exam_id, code) SELECT e.id, upper(d->>'examToken') FROM doc JOIN exams e ON e.legacy_id = doc.id WHERE c = 'exam_schedules' ON CONFLICT DO NOTHING;
INSERT INTO exam_questions (exam_id, question_id, topic_id, position, level, content, legacy_id)
SELECT e.id, q.id, q.topic_id, row_number() OVER (PARTITION BY e.id ORDER BY x.n, q.level, q.legacy_id), q.level,
       jsonb_build_object('stem', q.stem, 'options', q.options), split_part(q.legacy_id, '/', 2)
  FROM doc JOIN exams e ON e.legacy_id = doc.id, jsonb_array_elements_text(d->'domainIds') WITH ORDINALITY x(domain, n)
  JOIN doc o ON o.c = 'exam_questions' AND o.d->>'domainId' = x.domain JOIN questions q ON q.legacy_id = 'exam_questions/' || o.id
 WHERE doc.c = 'exam_schedules' AND e.mode = 'adaptive' AND q.archived_at IS NULL AND (q.scope = 'global' OR q.created_by = e.created_by)
   AND NOT EXISTS (SELECT 1 FROM exam_questions z WHERE z.exam_id = e.id);
INSERT INTO exam_questions (exam_id, question_id, position, content, legacy_id)
SELECT e.id, q.id, x.n, jsonb_build_object('stem', x.v->>'stem', 'options', pg_temp.opts(x.v->'options')), x.v->>'id'
  FROM doc JOIN exams e ON e.legacy_id = doc.id, jsonb_array_elements(d->'customQuestions') WITH ORDINALITY x(v, n)
  LEFT JOIN questions q ON q.legacy_id = 'exam_questions/' || (x.v->>'id')
 WHERE c = 'exam_schedules' AND e.mode = 'fixed' AND NOT EXISTS (SELECT 1 FROM exam_questions z WHERE z.exam_id = e.id);
INSERT INTO exam_question_answers (exam_question_id, answer, explanation)
SELECT eq.id, a.answer, a.explanation FROM exam_questions eq JOIN exams e ON e.id = eq.exam_id JOIN question_answers a ON a.question_id = eq.question_id WHERE e.mode = 'adaptive'
UNION ALL
SELECT eq.id, jsonb_build_array(x.v->'correctAnswer'), coalesce(x.v->>'explanation', '') FROM exam_questions eq JOIN exams e ON e.id = eq.exam_id AND e.mode = 'fixed'
  JOIN doc ON c = 'exam_schedules' AND doc.id = e.legacy_id, jsonb_array_elements(d->'customQuestions') x(v) WHERE x.v->>'id' = eq.legacy_id
ON CONFLICT DO NOTHING;

INSERT INTO attempts (exam_id, student_id, number, status, is_flagged, started_at, finished_at, legacy_id)
SELECT e.id, u.id, row_number() OVER (PARTITION BY e.id, u.id ORDER BY pg_temp.ts(d->'startedAt')),
       CASE d->>'status' WHEN 'in_progress' THEN 'in_progress' WHEN 'timed_out' THEN 'timed_out' WHEN 'terminated' THEN 'terminated' WHEN 'abandoned' THEN 'terminated' ELSE 'completed' END::attempt_status,
       d->>'status' = 'flagged', pg_temp.ts(d->'startedAt'), CASE WHEN d->>'status' <> 'in_progress' THEN coalesce(pg_temp.ts(d->'completedAt'), pg_temp.ts(d->'startedAt')) END, doc.id
  FROM doc JOIN exams e ON e.legacy_id = d->>'examScheduleId' JOIN users u ON u.auth_uid = d->>'studentId' WHERE c = 'exam_sessions' ON CONFLICT DO NOTHING;
INSERT INTO attempt_events (attempt_id, kind, happened_at)
SELECT a.id, lower(x.flag), coalesce(a.finished_at, a.started_at) FROM doc JOIN attempts a ON a.legacy_id = doc.id, jsonb_array_elements_text(coalesce(d->'anomalyFlags', '[]')) x(flag)
 WHERE c = 'exam_sessions' AND NOT EXISTS (SELECT 1 FROM attempt_events e WHERE e.attempt_id = a.id);
CREATE TEMP TABLE ans AS
  SELECT a.id AS attempt_id, a.exam_id, y.v, CASE x.v->>'cri' WHEN 'yakin' THEN true WHEN 'tidak_yakin' THEN false END AS sure FROM doc JOIN attempts a ON a.legacy_id = doc.id,
         jsonb_array_elements(coalesce(d->'domainResponses', '[]')) x(v), LATERAL (VALUES (x.v->'tier1'), (x.v->'tier2'), (x.v->'tier3')) y(v) WHERE c = 'exam_sessions' AND y.v IS NOT NULL
  UNION ALL SELECT a.id, a.exam_id, x.v, NULL FROM doc JOIN attempts a ON a.legacy_id = doc.id, jsonb_array_elements(coalesce(d->'customAnswers', '[]')) x(v) WHERE c = 'exam_sessions';
INSERT INTO attempt_answers (attempt_id, exam_question_id, answer, is_sure, spent_ms)
SELECT attempt_id, q.id, jsonb_build_array(v->'selectedAnswer'), sure, (v->>'timeSpentMs')::int FROM ans JOIN exam_questions q ON q.exam_id = ans.exam_id AND q.legacy_id = v->>'questionId' ON CONFLICT DO NOTHING;
INSERT INTO attempt_marks (attempt_id, exam_question_id, is_correct)
SELECT attempt_id, q.id, (v->>'isCorrect')::boolean FROM ans JOIN exam_questions q ON q.exam_id = ans.exam_id AND q.legacy_id = v->>'questionId' WHERE v ? 'isCorrect' ON CONFLICT DO NOTHING;
-- The 0 to 120 scale is kept as it was; the screens show percent.
INSERT INTO grade_entries (attempt_id, score, max_score, created_at)
SELECT a.id, (d->>'numericScore')::numeric, CASE e.mode WHEN 'adaptive' THEN 120 ELSE 100 END, a.finished_at
  FROM doc JOIN attempts a ON a.legacy_id = doc.id JOIN exams e ON e.id = a.exam_id
 WHERE c = 'exam_sessions' AND jsonb_typeof(d->'numericScore') = 'number' AND a.finished_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM grade_entries g WHERE g.attempt_id = a.id);

INSERT INTO class_messages (class_id, sender_id, body, legacy_id, created_at)
SELECT k.id, u.id, d->>'text', doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at) FROM doc JOIN classes k ON k.legacy_id = d->>'classId' JOIN users u ON u.auth_uid = d->>'senderId'
 WHERE c = 'class_messages' AND trim(d->>'text') <> '' ON CONFLICT DO NOTHING;
INSERT INTO direct_messages (sender_id, receiver_id, body, legacy_id, created_at, read_at)
SELECT s.id, r.id, d->>'content', doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at), pg_temp.ts(d->'readAt') FROM doc
  JOIN users s ON s.auth_uid = d->>'senderId' JOIN users r ON r.auth_uid = d->>'receiverId' WHERE c = 'messages' ON CONFLICT DO NOTHING;
-- The old app sometimes sent the same notice twice. Both are kept, but only the first keeps the key that prevents doubles.
INSERT INTO notifications (user_id, kind, title, body, link, dedupe_key, legacy_id, created_at, read_at)
SELECT u.id, d->>'type', d->>'title', coalesce(d->>'body', ''), coalesce(d->>'link', ''), CASE WHEN row_number() OVER (PARTITION BY u.id, d->>'dedupeKey' ORDER BY row_at, doc.id) = 1 THEN d->>'dedupeKey' END, doc.id, coalesce(pg_temp.ts(d->'createdAt'), row_at),
       CASE WHEN (d->>'read')::boolean THEN coalesce(pg_temp.ts(d->'createdAt'), row_at) END
  FROM doc JOIN users u ON u.auth_uid = d->>'userId' WHERE c = 'notifications' ON CONFLICT DO NOTHING;

-- What changed in a question or a material before the move, kept as history.
INSERT INTO audit_events (action, target_type, target_id, details, created_at)
SELECT 'question_changed', 'question', q.id, v, coalesce(pg_temp.ts(v->'editedAt'), pg_temp.ts(v->'timestamp'), q.created_at)
  FROM doc JOIN questions q ON q.legacy_id = 'exam_questions/' || doc.id, jsonb_array_elements(CASE WHEN jsonb_typeof(d->'versionHistory') = 'array' THEN d->'versionHistory' ELSE '[]' END) v
 WHERE c = 'exam_questions' AND NOT EXISTS (SELECT 1 FROM audit_events e WHERE e.action = 'question_changed' AND e.target_id = q.id)
UNION ALL
SELECT 'material_changed', 'material', m.id, v, coalesce(pg_temp.ts(v->'editedAt'), pg_temp.ts(v->'timestamp'), m.updated_at)
  FROM doc JOIN materials m ON m.legacy_id = doc.id, jsonb_array_elements(CASE WHEN jsonb_typeof(d->'editLog') = 'array' THEN d->'editLog' ELSE '[]' END) v
 WHERE c = 'materials' AND NOT EXISTS (SELECT 1 FROM audit_events e WHERE e.action = 'material_changed' AND e.target_id = m.id);

-- Nothing may disappear quietly: old and new counts must match, or the whole copy is undone.
CREATE TABLE IF NOT EXISTS copy_report (collection text PRIMARY KEY, old_rows int, new_rows int);
INSERT INTO copy_report
  SELECT 'users', count(*), (SELECT count(*) FROM users) FROM doc WHERE c = 'users'
  UNION ALL SELECT 'learning goals', count(*), (SELECT count(*) FROM topics WHERE legacy_id IS NOT NULL) FROM doc WHERE c = 'tp_definitions'
  UNION ALL SELECT 'system notes', (SELECT count(*) FROM doc, jsonb_array_elements_text(coalesce(d->'anomalyFlags', '[]')) WHERE c = 'exam_sessions'), (SELECT count(*) FROM attempt_events)
  UNION ALL SELECT 'materials', count(*), (SELECT count(*) FROM materials) FROM doc WHERE c = 'materials'
  UNION ALL SELECT 'edit history', (SELECT count(*) FROM doc, jsonb_array_elements(coalesce(CASE c WHEN 'materials' THEN d->'editLog' ELSE d->'versionHistory' END, '[]')) WHERE c IN ('materials', 'exam_questions')), (SELECT count(*) FROM audit_events WHERE action IN ('question_changed', 'material_changed'))
  UNION ALL SELECT 'classes', count(*), (SELECT count(*) FROM classes) FROM doc WHERE c = 'classes'
  UNION ALL SELECT 'class members', (SELECT count(*) FROM (SELECT id, d->>'teacherId' FROM doc WHERE c = 'classes' UNION SELECT id, jsonb_array_elements_text(coalesce(d->'studentIds', '[]')) FROM doc WHERE c = 'classes') x), (SELECT count(*) FROM class_members)
  UNION ALL SELECT 'question_bank', count(*), (SELECT count(*) FROM questions WHERE legacy_id LIKE 'question_bank/%') FROM doc WHERE c = 'question_bank'
  UNION ALL SELECT 'exam_questions', count(*), (SELECT count(*) FROM questions WHERE legacy_id LIKE 'exam_questions/%') FROM doc WHERE c = 'exam_questions'
  UNION ALL SELECT 'assignments', count(*), (SELECT count(*) FROM assignments) FROM doc WHERE c = 'assignments'
  UNION ALL SELECT 'submissions', (SELECT count(*) FROM doc, jsonb_object_keys(coalesce(d->'submissions', '{}')) WHERE c = 'assignments'), (SELECT count(*) FROM submissions)
  UNION ALL SELECT 'assignment grades', (SELECT count(*) FROM doc, jsonb_each(coalesce(d->'submissions', '{}')) x(k, v) WHERE c = 'assignments' AND jsonb_typeof(v->'grade') = 'number'), (SELECT count(*) FROM grade_entries WHERE submission_id IS NOT NULL)
  UNION ALL SELECT 'exam_schedules', count(*), (SELECT count(*) FROM exams) FROM doc WHERE c = 'exam_schedules'
  UNION ALL SELECT 'exam_sessions', count(*), (SELECT count(*) FROM attempts) FROM doc WHERE c = 'exam_sessions'
  UNION ALL SELECT 'exam answers', (SELECT count(*) FROM ans), (SELECT count(*) FROM attempt_answers)
  UNION ALL SELECT 'practice results', (SELECT count(*) FROM doc, jsonb_each(coalesce(d->'topicProgress', '{}')) x(k, v), jsonb_object_keys(x.v) WHERE c = 'users'), (SELECT count(*) FROM practice_attempts)
  UNION ALL SELECT 'class_messages', count(*), (SELECT count(*) FROM class_messages) FROM doc WHERE c = 'class_messages'
  UNION ALL SELECT 'messages', count(*), (SELECT count(*) FROM direct_messages) FROM doc WHERE c = 'messages'
  UNION ALL SELECT 'teacher notes', count(*), (SELECT count(*) FROM student_notes WHERE author_id IS NULL) FROM doc WHERE c = 'users' AND trim(coalesce(d->>'teacherNotes', '')) <> ''
  UNION ALL SELECT 'notifications', count(*), (SELECT count(*) FROM notifications) FROM doc WHERE c = 'notifications'
ON CONFLICT (collection) DO UPDATE SET old_rows = excluded.old_rows, new_rows = excluded.new_rows;
DO $$ DECLARE bad text; BEGIN
  SELECT string_agg(format('%s: %s became %s', collection, old_rows, new_rows), '; ') INTO bad FROM copy_report WHERE old_rows IS DISTINCT FROM new_rows;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Copy stopped. %', bad; END IF;
END $$;
COMMIT;
