-- The app runs its queries as `akurat_app`, so the row policies always apply.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'akurat_app') THEN CREATE ROLE akurat_app NOLOGIN; END IF;
  EXECUTE format('GRANT akurat_app TO %I', current_user);
END $$;
-- Compiling these short queries takes far longer than running them.
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET jit = off', current_database()); END $$;
GRANT USAGE ON SCHEMA public TO akurat_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  schools, users, school_teachers, student_notes, subjects, modules, topics, materials, material_sections, material_reads,
  classes, class_members, class_materials, class_activities, study_plan_items, questions, question_answers, question_reviews,
  practice_attempts, assignments, submissions, exams, exam_codes, exam_questions, exam_question_answers, attempts, attempt_answers,
  attempt_marks, attempt_events, grade_entries, class_messages, direct_messages, notifications, media, audit_events TO akurat_app;

-- The admin pages and the official exam still speak the old document shape. This view answers them from the new tables.
CREATE FUNCTION legacy_ts(t timestamptz) RETURNS jsonb LANGUAGE sql IMMUTABLE AS
  $$ SELECT CASE WHEN t IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('seconds', floor(extract(epoch FROM t))::bigint, 'nanoseconds', 0) END $$;
CREATE FUNCTION legacy_options(o jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS
  $$ SELECT coalesce(jsonb_object_agg(x->>'key', x->>'text'), '{}') FROM jsonb_array_elements(o) x $$;
CREATE FUNCTION legacy_path(l int) RETURNS text LANGUAGE sql IMMUTABLE AS
  $$ SELECT (ARRAY['sangat_mudah','mudah','sedang_a','anchor','sedang_b','sukar','sangat_sukar'])[l] $$;

CREATE VIEW legacy_documents AS
SELECT 'users'::text AS collection, auth_uid AS id, jsonb_build_object('uid', auth_uid, 'email', email, 'displayName', display_name, 'photoURL', coalesce(photo_url, google_photo_url),
    'role', role, 'isActive', is_active, 'createdAt', legacy_ts(created_at), 'lastLoginAt', legacy_ts(last_login_at), 'settings', preferences, 'profile', profile - 'stats',
    'stats', coalesce(profile->'stats', '{}')) AS data, created_at, updated_at FROM users
UNION ALL
SELECT 'classes', coalesce(c.legacy_id, c.id::text), jsonb_build_object('name', c.name, 'subject', c.subject, 'taxonomy', c.taxonomy, 'joinCode', c.join_code, 'status', CASE WHEN c.archived_at IS NULL THEN 'active' ELSE 'archived' END,
    'teacherId', t.auth_uid, 'teacherName', t.display_name, 'createdAt', legacy_ts(c.created_at),
    'studentIds', coalesce((SELECT jsonb_agg(u.auth_uid) FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = c.id AND m.role = 'student' AND m.left_at IS NULL), '[]'),
    'materialIds', coalesce((SELECT jsonb_agg(coalesce(x.legacy_id, x.id::text)) FROM class_materials k JOIN materials x ON x.id = k.material_id WHERE k.class_id = c.id), '[]')), c.created_at, c.created_at
  FROM classes c LEFT JOIN LATERAL (SELECT u.* FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = c.id AND m.role = 'teacher' ORDER BY m.left_at IS NOT NULL, m.joined_at LIMIT 1) t ON true
UNION ALL
SELECT 'materials', coalesce(m.legacy_id, m.id::text), jsonb_build_object('title', m.title, 'description', m.summary, 'topic', d.slug, 'subtopic', t.slug, 'status', m.status, 'order', m.position,
    'estimatedTime', m.minutes, 'taxonomy', m.taxonomy, 'learningObjectives', m.objectives, 'prerequisites', m.prerequisites, 'createdBy', u.auth_uid, 'createdByName', u.display_name,
    'content', coalesce((SELECT string_agg(b->>'text', E'\n' ORDER BY s.position, n) FROM material_sections s, jsonb_array_elements(s.blocks) WITH ORDINALITY x(b, n) WHERE s.material_id = m.id AND b->>'type' IN ('markdown', 'text')), ''),
    'createdAt', legacy_ts(m.created_at), 'updatedAt', legacy_ts(m.updated_at)), m.created_at, m.updated_at
  FROM materials m JOIN topics t ON t.id = m.topic_id JOIN modules d ON d.id = t.module_id JOIN users u ON u.id = m.created_by WHERE m.archived_at IS NULL
UNION ALL
SELECT CASE WHEN q.used_for = 'exam' THEN 'exam_questions' ELSE 'question_bank' END, coalesce(split_part(q.legacy_id, '/', 2), q.id::text), jsonb_build_object('stem', q.stem, 'options', legacy_options(q.options),
    'correctAnswer', a.answer->0, 'explanation', a.explanation, 'topic', d.slug, 'subtopic', t.slug, 'module', d.slug, 'domainId', coalesce(t.legacy_id, t.id::text), 'domainName', t.name,
    'difficulty', CASE WHEN q.used_for = 'exam' THEN CASE q.level WHEN 1 THEN 'sangat_mudah' WHEN 2 THEN 'mudah' WHEN 6 THEN 'sukar' WHEN 7 THEN 'sangat_sukar' ELSE 'sedang' END
      WHEN q.level <= 2 THEN 'easy' WHEN q.level <= 5 THEN 'moderate' ELSE 'hard' END, 'tierPath', legacy_path(q.level), 'cognitiveLevel', q.cognitive_level, 'misconceptions', a.misconceptions,
    'baseTime', q.seconds, 'taxonomy', q.taxonomy, 'status', CASE WHEN q.archived_at IS NULL THEN 'active' ELSE 'inactive' END, 'createdBy', u.auth_uid, 'ownerId', u.auth_uid,
    'visibility', CASE WHEN q.scope = 'global' OR r.id IS NOT NULL THEN 'global' ELSE 'private' END, 'approvalStatus', CASE WHEN r.id IS NOT NULL THEN 'pending' WHEN q.scope = 'global' THEN 'approved' END,
    'createdAt', legacy_ts(q.created_at), 'updatedAt', legacy_ts(q.updated_at)), q.created_at, q.updated_at
  FROM questions q JOIN question_answers a ON a.question_id = q.id JOIN topics t ON t.id = q.topic_id JOIN modules d ON d.id = t.module_id LEFT JOIN users u ON u.id = q.created_by
  LEFT JOIN question_reviews r ON r.question_id = q.id AND r.status = 'pending'
UNION ALL
SELECT 'tp_definitions', coalesce(t.legacy_id, t.id::text), jsonb_build_object('code', t.code, 'name', t.name, 'description', t.description, 'subject', s.name, 'module', d.slug,
    'scope', CASE WHEN t.is_shared THEN 'global' ELSE 'private' END, 'ownerId', u.auth_uid, 'order', t.position, 'createdAt', legacy_ts(t.created_at)), t.created_at, t.created_at
  FROM topics t JOIN modules d ON d.id = t.module_id JOIN subjects s ON s.id = d.subject_id LEFT JOIN users u ON u.id = t.created_by WHERE t.archived_at IS NULL
UNION ALL
SELECT 'exam_schedules', coalesce(e.legacy_id, e.id::text), jsonb_build_object('title', e.title, 'status', e.status, 'examType', CASE e.mode WHEN 'adaptive' THEN 'tp' ELSE 'custom' END, 'examToken', x.code,
    'classId', coalesce(c.legacy_id, c.id::text), 'className', c.name, 'teacherId', u.auth_uid, 'teacherName', u.display_name, 'durationMinutes', e.duration_minutes, 'maxAttempts', e.max_attempts,
    'scheduledAt', legacy_ts(e.opens_at), 'closesAt', legacy_ts(e.closes_at), 'createdAt', legacy_ts(e.created_at),
    'domainIds', coalesce((SELECT jsonb_agg(DISTINCT coalesce(t.legacy_id, t.id::text)) FROM exam_questions q JOIN topics t ON t.id = q.topic_id WHERE q.exam_id = e.id), '[]')), e.created_at, e.updated_at
  FROM exams e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = e.created_by LEFT JOIN exam_codes x ON x.exam_id = e.id
UNION ALL
SELECT 'exam_sessions', coalesce(a.legacy_id, a.id::text), jsonb_build_object('examScheduleId', coalesce(e.legacy_id, e.id::text), 'classId', coalesce(c.legacy_id, c.id::text), 'studentId', s.auth_uid,
    'teacherId', u.auth_uid, 'examTitle', e.title, 'examType', CASE e.mode WHEN 'adaptive' THEN 'tp' ELSE 'custom' END, 'status', CASE WHEN a.is_flagged AND a.status = 'completed' THEN 'flagged' ELSE a.status::text END,
    'startedAt', legacy_ts(a.started_at), 'completedAt', legacy_ts(a.finished_at), 'durationMinutes', e.duration_minutes,
    'numericScore', (SELECT g.score::float8 FROM grade_entries g WHERE g.attempt_id = a.id ORDER BY g.revision DESC LIMIT 1),
    'anomalyFlags', coalesce((SELECT jsonb_agg(upper(v.kind)) FROM attempt_events v WHERE v.attempt_id = a.id), '[]')), a.started_at, coalesce(a.finished_at, a.started_at)
  FROM attempts a JOIN exams e ON e.id = a.exam_id JOIN classes c ON c.id = e.class_id JOIN users s ON s.id = a.student_id JOIN users u ON u.id = e.created_by
UNION ALL
SELECT collection, id, data, created_at, updated_at FROM documents WHERE collection = 'exam_sessions' AND NOT data ? 'examScheduleId';

-- Writes from the admin pages land in the real tables.
CREATE FUNCTION legacy_topic(module text, topic text, title text, owner uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE s uuid; m uuid; t uuid; ms text := trim(both '-' from regexp_replace(lower(coalesce(nullif(module, ''), 'lainnya')), '[^a-z0-9]+', '-', 'g'));
  ts text := trim(both '-' from regexp_replace(lower(coalesce(nullif(topic, ''), title)), '[^a-z0-9]+', '-', 'g'));
BEGIN
  SELECT id INTO s FROM subjects WHERE slug = 'kimia';
  IF s IS NULL THEN INSERT INTO subjects (name, slug) VALUES ('Kimia', 'kimia') RETURNING id INTO s; END IF;
  SELECT id INTO m FROM modules WHERE slug = ms ORDER BY id LIMIT 1;
  IF m IS NULL THEN INSERT INTO modules (subject_id, name, slug) VALUES (s, upper(left(ms, 1)) || replace(substr(ms, 2), '-', ' '), ms) RETURNING id INTO m; END IF;
  SELECT id INTO t FROM topics WHERE module_id = m AND slug = ts;
  IF t IS NULL THEN INSERT INTO topics (module_id, name, slug, created_by) VALUES (m, upper(left(ts, 1)) || replace(substr(ts, 2), '-', ' '), ts, owner) RETURNING id INTO t; END IF;
  RETURN t;
END $$;
CREATE FUNCTION legacy_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb; k text; row_id uuid; owner uuid; lvl int; topic uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    k := OLD.id;
    IF OLD.collection = 'users' THEN
      UPDATE class_members SET left_at = now() WHERE user_id = (SELECT id FROM users WHERE auth_uid = k) AND left_at IS NULL;
      -- Grades keep their owner row; what identifies the person is removed.
      UPDATE users SET email = 'dihapus-' || id || '@akurat.invalid', display_name = 'Akun yang sudah dihapus', auth_uid = 'dihapus-' || id, google_photo_url = NULL, photo_url = NULL,
        is_active = false, profile = '{}', preferences = '{}', updated_at = now() WHERE auth_uid = k;
    ELSIF OLD.collection = 'materials' THEN UPDATE materials SET archived_at = now() WHERE coalesce(legacy_id, id::text) = k;
    ELSIF OLD.collection IN ('question_bank', 'exam_questions') THEN UPDATE questions SET archived_at = now() WHERE coalesce(split_part(legacy_id, '/', 2), id::text) = k;
    ELSIF OLD.collection = 'tp_definitions' THEN UPDATE topics SET archived_at = now() WHERE coalesce(legacy_id, id::text) = k;
    ELSIF OLD.collection = 'classes' THEN
      SELECT id INTO row_id FROM classes WHERE coalesce(legacy_id, id::text) = k;
      -- A class with students or work in it is archived: their grades hang on it.
      IF EXISTS (SELECT 1 FROM class_members WHERE class_id = row_id AND role = 'student') THEN UPDATE classes SET archived_at = coalesce(archived_at, now()) WHERE id = row_id;
      ELSE
        BEGIN
          DELETE FROM class_materials WHERE class_id = row_id;
          DELETE FROM class_members WHERE class_id = row_id;
          DELETE FROM classes WHERE id = row_id;
        EXCEPTION WHEN foreign_key_violation THEN UPDATE classes SET archived_at = coalesce(archived_at, now()) WHERE id = row_id;
        END;
      END IF;
    ELSIF OLD.collection = 'exam_schedules' THEN
      SELECT id INTO row_id FROM exams WHERE coalesce(legacy_id, id::text) = k;
      IF EXISTS (SELECT 1 FROM attempts WHERE exam_id = row_id) THEN RAISE EXCEPTION 'Ujian ini sudah punya hasil siswa. Hapus sesinya dulu, atau tutup saja ujiannya.' USING ERRCODE = 'AK400'; END IF;
      DELETE FROM exams WHERE id = row_id;
    ELSIF OLD.collection = 'exam_sessions' THEN
      SELECT id INTO row_id FROM attempts WHERE coalesce(legacy_id, id::text) = k;
      IF row_id IS NULL THEN DELETE FROM documents WHERE collection = 'exam_sessions' AND id = k;
      ELSE
        PERFORM set_config('app.purge', 'on', true);
        DELETE FROM grade_entries WHERE attempt_id = row_id;
        PERFORM set_config('app.purge', '', true);
        DELETE FROM attempts WHERE id = row_id;
      END IF;
    ELSE RAISE EXCEPTION 'Deleting % is not supported here', OLD.collection; END IF;
    RETURN OLD;
  END IF;
  d := NEW.data; k := NEW.id;
  IF NEW.collection = 'users' THEN
    INSERT INTO users (auth_uid, email, display_name, role, google_photo_url, is_active, preferences, profile, last_login_at)
    VALUES (k, d->>'email', coalesce(nullif(d->>'displayName', ''), split_part(d->>'email', '@', 1)), coalesce(d->>'role', 'student')::user_role, d->>'photoURL', coalesce((d->>'isActive')::boolean, true),
      coalesce(d->'settings', '{}'), coalesce(d->'profile', '{}'), now())
    ON CONFLICT (auth_uid) DO UPDATE SET email = excluded.email, display_name = excluded.display_name, role = excluded.role, is_active = excluded.is_active, preferences = excluded.preferences,
      profile = excluded.profile || jsonb_strip_nulls(jsonb_build_object('stats', users.profile->'stats')),
      google_photo_url = CASE WHEN users.photo_url IS NULL THEN excluded.google_photo_url ELSE users.google_photo_url END,
      last_login_at = coalesce(to_timestamp((d->'lastLoginAt'->>'seconds')::numeric), users.last_login_at), updated_at = now();
    RETURN NEW;
  END IF;
  SELECT id INTO owner FROM users WHERE auth_uid = coalesce(d->>'ownerId', d->>'createdByUid', d->>'createdBy');
  IF owner IS NULL THEN SELECT id INTO owner FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1; END IF;
  IF NEW.collection = 'classes' THEN
    SELECT id INTO owner FROM users WHERE auth_uid = d->>'teacherId' AND role <> 'student';
    IF owner IS NULL THEN RAISE EXCEPTION 'Guru kelas ini tidak ditemukan.' USING ERRCODE = 'AK400'; END IF;
    SELECT id INTO row_id FROM classes WHERE coalesce(legacy_id, id::text) = k;
    IF row_id IS NULL THEN
      INSERT INTO classes (legacy_id, subject, name, join_code) VALUES (k, coalesce(d->>'subject', ''), d->>'name', upper(d->>'joinCode')) RETURNING id INTO row_id;
    END IF;
    UPDATE classes SET name = d->>'name', subject = coalesce(d->>'subject', ''), taxonomy = nullif(d->'taxonomy', 'null'),
      archived_at = CASE WHEN d->>'status' = 'archived' THEN coalesce(archived_at, now()) END WHERE id = row_id;
    IF NOT EXISTS (SELECT 1 FROM class_members WHERE class_id = row_id AND user_id = owner AND role = 'teacher' AND left_at IS NULL) THEN
      UPDATE class_members SET left_at = now() WHERE class_id = row_id AND role = 'teacher' AND left_at IS NULL;
      INSERT INTO class_members (class_id, user_id, role) VALUES (row_id, owner, 'teacher') ON CONFLICT (class_id, user_id) DO UPDATE SET role = 'teacher', left_at = NULL;
    END IF;
  ELSIF NEW.collection = 'materials' THEN
    topic := legacy_topic(d->>'topic', d->>'subtopic', d->>'title', owner);
    SELECT id INTO row_id FROM materials WHERE coalesce(legacy_id, id::text) = k;
    IF row_id IS NULL THEN INSERT INTO materials (legacy_id, topic_id, created_by, title) VALUES (k, topic, owner, d->>'title') RETURNING id INTO row_id; END IF;
    UPDATE materials SET topic_id = topic, taxonomy = nullif(d->'taxonomy', 'null'), title = d->>'title', summary = coalesce(d->>'description', ''), minutes = greatest(coalesce((d->>'estimatedTime')::numeric::int, 10), 1), status = coalesce(d->>'status', 'draft')::publish_status,
      position = coalesce((d->>'order')::numeric::int, 0), objectives = coalesce(d->'learningObjectives', '[]'), prerequisites = coalesce(d->'prerequisites', '[]'), updated_at = now() WHERE id = row_id;
    IF TG_OP = 'INSERT' OR d->>'content' IS DISTINCT FROM OLD.data->>'content' THEN
      DELETE FROM material_sections WHERE material_id = row_id;
      INSERT INTO material_sections (material_id, position, title, blocks)
      SELECT row_id, n, coalesce(nullif(trim(ltrim(split_part(txt, E'\n', 1), '# ')), ''), 'Bagian ' || n), jsonb_build_array(jsonb_build_object('type', 'markdown', 'text', txt))
        FROM regexp_split_to_table(coalesce(d->>'content', ''), E'\n(?=## )') WITH ORDINALITY p(txt, n);
    END IF;
  ELSIF NEW.collection IN ('question_bank', 'exam_questions') THEN
    lvl := coalesce(array_position(ARRAY['sangat_mudah','mudah','sedang_a','anchor','sedang_b','sukar','sangat_sukar'], d->>'tierPath'), CASE d->>'difficulty' WHEN 'easy' THEN 2 WHEN 'hard' THEN 6 ELSE 4 END);
    SELECT id INTO topic FROM topics WHERE coalesce(legacy_id, id::text) = d->>'domainId';
    IF topic IS NULL THEN topic := legacy_topic(coalesce(d->>'topic', d->>'module'), coalesce(d->>'subtopic', d->>'domainName'), 'Umum', owner); END IF;
    SELECT id INTO row_id FROM questions WHERE coalesce(split_part(legacy_id, '/', 2), id::text) = k;
    IF row_id IS NULL THEN
      INSERT INTO questions (legacy_id, topic_id, scope, used_for, created_by, level, stem, options)
      VALUES (NEW.collection || '/' || k, topic, 'global', CASE WHEN NEW.collection = 'exam_questions' THEN 'exam' ELSE 'practice' END::question_use, owner, lvl, d->>'stem', '[{"key":"A","text":"-"},{"key":"B","text":"-"}]') RETURNING id INTO row_id;
      INSERT INTO question_answers (question_id, answer) VALUES (row_id, '[]');
    END IF;
    UPDATE questions SET topic_id = topic, taxonomy = nullif(d->'taxonomy', 'null'), stem = d->>'stem', cognitive_level = coalesce(d->>'cognitiveLevel', ''), seconds = nullif((d->>'baseTime')::numeric::int, 0), updated_at = now(),
      level = CASE WHEN TG_OP = 'UPDATE' AND d->>'difficulty' = OLD.data->>'difficulty' AND d->>'tierPath' IS NOT DISTINCT FROM OLD.data->>'tierPath' THEN level ELSE lvl END,
      options = (SELECT jsonb_agg(coalesce((SELECT o FROM jsonb_array_elements(questions.options) o WHERE o->>'key' = key), '{}') || jsonb_build_object('key', key, 'text', value) ORDER BY key) FROM jsonb_each_text(d->'options') WHERE value <> ''),
      scope = CASE WHEN d->>'approvalStatus' = 'approved' THEN 'global' ELSE scope END, archived_at = CASE WHEN d->>'status' = 'inactive' THEN coalesce(archived_at, now()) END WHERE id = row_id;
    UPDATE question_answers SET answer = CASE WHEN jsonb_array_length(answer) > 1 THEN answer ELSE jsonb_build_array(d->'correctAnswer') END, explanation = coalesce(d->>'explanation', ''), misconceptions = coalesce(d->'misconceptions', misconceptions) WHERE question_id = row_id;
    IF d->>'approvalStatus' IN ('approved', 'rejected') THEN
      UPDATE question_reviews SET status = (d->>'approvalStatus')::review_status, reviewed_at = now(), reviewed_by = coalesce((SELECT id FROM users WHERE auth_uid = d->>'approvedBy'), (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1))
       WHERE question_id = row_id AND status = 'pending';
    END IF;
  ELSIF NEW.collection = 'exam_schedules' THEN
    IF d->>'status' = 'active' AND NOT EXISTS (SELECT 1 FROM exams e JOIN exam_questions q ON q.exam_id = e.id WHERE coalesce(e.legacy_id, e.id::text) = k) THEN
      RAISE EXCEPTION 'Ujian ini belum punya soal, jadi belum bisa dibuka.' USING ERRCODE = 'AK400'; END IF;
    UPDATE exams SET status = (d->>'status')::exam_status, title = coalesce(nullif(trim(d->>'title'), ''), title), duration_minutes = coalesce((d->>'durationMinutes')::numeric::int, duration_minutes), updated_at = now() WHERE coalesce(legacy_id, id::text) = k;
  ELSIF NEW.collection = 'exam_sessions' THEN
    INSERT INTO documents (collection, id, data) VALUES ('exam_sessions', k, d) ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, updated_at = now();
  ELSE RAISE EXCEPTION 'Writing % is not supported here', NEW.collection; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER legacy_documents_write INSTEAD OF INSERT OR UPDATE OR DELETE ON legacy_documents FOR EACH ROW EXECUTE FUNCTION legacy_write();

-- Facts a student needs without seeing the questions themselves.
CREATE FUNCTION exam_facts(e uuid) RETURNS TABLE (questions int, topics text[]) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN x.mode = 'adaptive' THEN count(DISTINCT q.topic_id)::int * 3 ELSE count(q.id)::int END, array_remove(array_agg(DISTINCT t.name), NULL)
    FROM exams x LEFT JOIN exam_questions q ON q.exam_id = x.id LEFT JOIN topics t ON t.id = q.topic_id
   WHERE x.id = e AND in_class(x.class_id) GROUP BY x.mode $$;
CREATE FUNCTION exam_counts(e uuid) RETURNS TABLE (working int, finished int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*) FILTER (WHERE a.status = 'in_progress')::int, count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'in_progress')::int
    FROM attempts a WHERE a.exam_id = e AND in_class(exam_class(e), 'teacher') $$;
-- Whose own questions the signed-in person may practise with: their teachers', their colleagues' and their own.
CREATE FUNCTION may_practise(q questions) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.archived_at IS NULL AND q.used_for <> 'exam' AND (q.scope = 'global' OR q.created_by = me() OR q.school_id IN (SELECT my_schools()) OR EXISTS (
    SELECT 1 FROM class_members s JOIN class_members t USING (class_id)
     WHERE s.user_id = me() AND s.left_at IS NULL AND t.user_id = q.created_by AND t.role = 'teacher' AND t.left_at IS NULL)) $$;
CREATE FUNCTION practice_level(l int) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN l <= 2 THEN 1 WHEN l <= 5 THEN 2 ELSE 3 END $$;
CREATE FUNCTION practice_counts() RETURNS TABLE (topic_id uuid, level int, n int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (SELECT q.topic_id, t.module_id, practice_level(q.level) AS level, count(*)::int AS n
    FROM questions q JOIN topics t ON t.id = q.topic_id WHERE may_practise(q) GROUP BY 1, 2, 3)
  SELECT c.topic_id, c.level, c.n FROM c
  UNION ALL SELECT t.id, c.level, sum(c.n)::int FROM topics t JOIN c USING (module_id) WHERE t.slug = 'latihan-campuran' GROUP BY 1, 2 $$;
