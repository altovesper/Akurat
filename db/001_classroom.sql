-- AKURAT classroom schema (PostgreSQL 14 or newer). The official exam stays in `documents` until its own phase.
-- Every policy reads the signed-in user from `app.user_id`, set once per transaction by the server.

DO $$ BEGIN
  IF current_setting('server_version_num')::int >= 180000 THEN
    CREATE FUNCTION new_id() RETURNS uuid LANGUAGE sql VOLATILE AS 'SELECT uuidv7()';
  ELSE
    CREATE FUNCTION new_id() RETURNS uuid LANGUAGE sql VOLATILE AS 'SELECT gen_random_uuid()';
  END IF;
END $$;

CREATE TYPE user_role      AS ENUM ('student', 'teacher', 'admin');
CREATE TYPE class_role     AS ENUM ('student', 'teacher');
CREATE TYPE publish_status AS ENUM ('draft', 'published');
CREATE TYPE question_scope AS ENUM ('global', 'school');
CREATE TYPE question_kind  AS ENUM ('single', 'multiple', 'true_false', 'short');
CREATE TYPE question_use   AS ENUM ('practice', 'exam', 'both');
CREATE TYPE review_status  AS ENUM ('pending', 'approved', 'rejected', 'withdrawn');
CREATE TYPE exam_mode      AS ENUM ('adaptive', 'fixed');
CREATE TYPE exam_status    AS ENUM ('draft', 'active', 'closed');
CREATE TYPE attempt_status AS ENUM ('in_progress', 'completed', 'timed_out', 'terminated');
CREATE TYPE activity_kind  AS ENUM ('practice', 'reading', 'practicum', 'presentation', 'other');

-- People and schools ---------------------------------------------------------
CREATE TABLE schools (
  id uuid PRIMARY KEY DEFAULT new_id(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  city text,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT new_id(),
  auth_uid text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text NOT NULL,
  role user_role NOT NULL,
  google_photo_url text,
  photo_url text,
  is_active boolean NOT NULL DEFAULT true,
  preferences jsonb NOT NULL DEFAULT '{}',
  profile jsonb NOT NULL DEFAULT '{}',
  exam_intro_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE school_teachers (
  school_id uuid NOT NULL REFERENCES schools,
  user_id uuid NOT NULL REFERENCES users,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  PRIMARY KEY (school_id, user_id)
);
-- What a teacher writes about a student. The author is unknown for notes from the old app.
CREATE TABLE student_notes (
  id uuid PRIMARY KEY DEFAULT new_id(),
  student_id uuid NOT NULL REFERENCES users,
  author_id uuid REFERENCES users,
  body text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX student_notes_one ON student_notes (student_id, author_id);
CREATE INDEX school_teachers_user ON school_teachers (user_id) WHERE left_at IS NULL;

-- One list of topics for materials, practice and exams -----------------------
CREATE TABLE subjects (
  id uuid PRIMARY KEY DEFAULT new_id(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE
);
CREATE TABLE modules (
  id uuid PRIMARY KEY DEFAULT new_id(),
  subject_id uuid NOT NULL REFERENCES subjects,
  name text NOT NULL,
  slug text NOT NULL,
  position int NOT NULL DEFAULT 0,
  UNIQUE (subject_id, slug)
);
CREATE TABLE topics (
  id uuid PRIMARY KEY DEFAULT new_id(),
  module_id uuid NOT NULL REFERENCES modules,
  name text NOT NULL,
  slug text NOT NULL,
  position int NOT NULL DEFAULT 0,
  code text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  style jsonb NOT NULL DEFAULT '{}',
  is_shared boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (module_id, slug)
);

-- Materials: one row per section so reading progress is real -----------------
CREATE TABLE materials (
  id uuid PRIMARY KEY DEFAULT new_id(),
  topic_id uuid NOT NULL REFERENCES topics,
  created_by uuid NOT NULL REFERENCES users,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  cover jsonb NOT NULL DEFAULT '{}',
  minutes int NOT NULL DEFAULT 10 CHECK (minutes > 0),
  objectives jsonb NOT NULL DEFAULT '[]',
  prerequisites jsonb NOT NULL DEFAULT '[]',
  position int NOT NULL DEFAULT 0,
  status publish_status NOT NULL DEFAULT 'draft',
  taxonomy jsonb,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX materials_topic ON materials (topic_id) WHERE archived_at IS NULL;
CREATE TABLE material_sections (
  id uuid PRIMARY KEY DEFAULT new_id(),
  material_id uuid NOT NULL REFERENCES materials ON DELETE CASCADE,
  position int NOT NULL,
  title text NOT NULL,
  blocks jsonb NOT NULL CHECK (jsonb_typeof(blocks) = 'array'),
  UNIQUE (material_id, position) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE material_reads (
  user_id uuid NOT NULL REFERENCES users,
  section_id uuid NOT NULL REFERENCES material_sections ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, section_id)
);

-- Classes --------------------------------------------------------------------
CREATE TABLE classes (
  id uuid PRIMARY KEY DEFAULT new_id(),
  school_id uuid REFERENCES schools,
  subject text NOT NULL,
  name text NOT NULL,
  color jsonb NOT NULL DEFAULT '{}',
  join_code text NOT NULL UNIQUE CHECK (join_code = upper(join_code)),
  taxonomy jsonb,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE TABLE class_members (
  class_id uuid NOT NULL REFERENCES classes,
  user_id uuid NOT NULL REFERENCES users,
  role class_role NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  chat_read_at timestamptz,
  PRIMARY KEY (class_id, user_id)
);
CREATE INDEX class_members_user ON class_members (user_id) WHERE left_at IS NULL;
CREATE TABLE class_materials (
  class_id uuid NOT NULL REFERENCES classes,
  material_id uuid NOT NULL REFERENCES materials,
  shared_by uuid NOT NULL REFERENCES users,
  shared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, material_id)
);
CREATE TABLE class_activities (
  id uuid PRIMARY KEY DEFAULT new_id(),
  class_id uuid NOT NULL REFERENCES classes,
  created_by uuid NOT NULL REFERENCES users,
  kind activity_kind NOT NULL,
  title text NOT NULL,
  note text NOT NULL DEFAULT '',
  topic_id uuid REFERENCES topics,
  material_id uuid REFERENCES materials,
  practice_level smallint CHECK (practice_level BETWEEN 1 AND 3),
  starts_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (kind <> 'practice' OR topic_id IS NOT NULL),
  CHECK (kind <> 'reading' OR material_id IS NOT NULL)
);
CREATE INDEX class_activities_when ON class_activities (class_id, starts_at);
CREATE TABLE study_plan_items (
  id uuid PRIMARY KEY DEFAULT new_id(),
  user_id uuid NOT NULL REFERENCES users,
  day date NOT NULL,
  title text NOT NULL,
  material_id uuid REFERENCES materials,
  topic_id uuid REFERENCES topics,
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_plan_user ON study_plan_items (user_id, day);

-- Questions: one store, answers kept apart -----------------------------------
CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT new_id(),
  topic_id uuid NOT NULL REFERENCES topics,
  scope question_scope NOT NULL DEFAULT 'school',
  used_for question_use NOT NULL DEFAULT 'both',
  created_by uuid REFERENCES users,
  school_id uuid REFERENCES schools,
  copied_from uuid REFERENCES questions,
  kind question_kind NOT NULL DEFAULT 'single',
  level smallint NOT NULL CHECK (level BETWEEN 1 AND 7),
  intro text NOT NULL DEFAULT '',
  stem text NOT NULL CHECK (length(trim(stem)) > 0),
  options jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(options) = 'array'),
  media jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(media) = 'array'),
  seconds int CHECK (seconds > 0),
  cognitive_level text NOT NULL DEFAULT '',
  taxonomy jsonb,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (scope = 'global' OR created_by IS NOT NULL),
  CHECK (kind = 'short' OR jsonb_array_length(options) >= 2)
);
CREATE INDEX questions_topic ON questions (topic_id, level) WHERE archived_at IS NULL;
CREATE INDEX questions_school ON questions (school_id, topic_id) WHERE scope = 'school' AND archived_at IS NULL;
CREATE INDEX questions_owner ON questions (created_by, topic_id) WHERE scope = 'school' AND archived_at IS NULL;
CREATE TABLE question_answers (
  question_id uuid PRIMARY KEY REFERENCES questions ON DELETE CASCADE,
  answer jsonb NOT NULL,
  explanation text NOT NULL DEFAULT '',
  media jsonb NOT NULL DEFAULT '[]',
  misconceptions jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE question_reviews (
  id uuid PRIMARY KEY DEFAULT new_id(),
  question_id uuid NOT NULL REFERENCES questions ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status review_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES users,
  reviewed_at timestamptz,
  note text NOT NULL DEFAULT '',
  CHECK (status NOT IN ('approved', 'rejected') OR reviewed_by IS NOT NULL)
);
CREATE UNIQUE INDEX question_reviews_one_pending ON question_reviews (question_id) WHERE status = 'pending';

CREATE TABLE practice_attempts (
  id uuid PRIMARY KEY DEFAULT new_id(),
  user_id uuid NOT NULL REFERENCES users,
  topic_id uuid NOT NULL REFERENCES topics,
  level smallint NOT NULL CHECK (level BETWEEN 1 AND 3),
  correct int NOT NULL CHECK (correct >= 0),
  total int NOT NULL CHECK (total > 0),
  finished_at timestamptz NOT NULL DEFAULT now(),
  CHECK (correct <= total)
);
CREATE INDEX practice_attempts_user ON practice_attempts (user_id, topic_id, level, finished_at DESC);

-- Assignments ----------------------------------------------------------------
CREATE TABLE assignments (
  id uuid PRIMARY KEY DEFAULT new_id(),
  class_id uuid NOT NULL REFERENCES classes,
  created_by uuid NOT NULL REFERENCES users,
  topic_id uuid REFERENCES topics,
  title text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  media jsonb NOT NULL DEFAULT '[]',
  due_at timestamptz,
  max_score numeric(6,2) NOT NULL DEFAULT 100 CHECK (max_score > 0),
  allow_late boolean NOT NULL DEFAULT false,
  status publish_status NOT NULL DEFAULT 'published',
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX assignments_due ON assignments (class_id, due_at) WHERE archived_at IS NULL;
CREATE TABLE submissions (
  id uuid PRIMARY KEY DEFAULT new_id(),
  assignment_id uuid NOT NULL REFERENCES assignments,
  student_id uuid NOT NULL REFERENCES users,
  body text NOT NULL DEFAULT '',
  links jsonb NOT NULL DEFAULT '[]',
  is_late boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  submitted_at_known boolean NOT NULL DEFAULT true,
  UNIQUE (assignment_id, student_id)
);
CREATE INDEX submissions_student ON submissions (student_id);

-- Exams keep their own copy of each question ---------------------------------
CREATE TABLE exams (
  id uuid PRIMARY KEY DEFAULT new_id(),
  class_id uuid NOT NULL REFERENCES classes,
  created_by uuid NOT NULL REFERENCES users,
  title text NOT NULL,
  mode exam_mode NOT NULL,
  opens_at timestamptz,
  closes_at timestamptz,
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  max_attempts int NOT NULL DEFAULT 1 CHECK (max_attempts >= 0),
  shuffle boolean NOT NULL DEFAULT false,
  guards jsonb NOT NULL DEFAULT '{}',
  status exam_status NOT NULL DEFAULT 'draft',
  results_released_at timestamptz,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at)
);
CREATE INDEX exams_class ON exams (class_id, opens_at);
CREATE TABLE exam_codes (
  exam_id uuid PRIMARY KEY REFERENCES exams ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code = upper(code))
);
CREATE TABLE exam_questions (
  id uuid PRIMARY KEY DEFAULT new_id(),
  exam_id uuid NOT NULL REFERENCES exams ON DELETE CASCADE,
  question_id uuid REFERENCES questions,
  topic_id uuid REFERENCES topics,
  position int NOT NULL,
  level smallint CHECK (level BETWEEN 1 AND 7),
  kind question_kind NOT NULL DEFAULT 'single',
  content jsonb NOT NULL,
  legacy_id text,
  UNIQUE (exam_id, position)
);
CREATE TABLE exam_question_answers (
  exam_question_id uuid PRIMARY KEY REFERENCES exam_questions ON DELETE CASCADE,
  answer jsonb NOT NULL,
  explanation text NOT NULL DEFAULT '',
  media jsonb NOT NULL DEFAULT '[]'
);
CREATE TABLE attempts (
  id uuid PRIMARY KEY DEFAULT new_id(),
  exam_id uuid NOT NULL REFERENCES exams,
  student_id uuid NOT NULL REFERENCES users,
  number int NOT NULL DEFAULT 1 CHECK (number > 0),
  status attempt_status NOT NULL DEFAULT 'in_progress',
  is_flagged boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  legacy_id text UNIQUE,
  UNIQUE (exam_id, student_id, number),
  CHECK (status = 'in_progress' OR finished_at IS NOT NULL)
);
CREATE UNIQUE INDEX attempts_one_open ON attempts (exam_id, student_id) WHERE status = 'in_progress';
CREATE INDEX attempts_student ON attempts (student_id);
CREATE TABLE attempt_answers (
  attempt_id uuid NOT NULL REFERENCES attempts ON DELETE CASCADE,
  exam_question_id uuid NOT NULL REFERENCES exam_questions,
  answer jsonb,
  is_sure boolean,
  is_marked boolean NOT NULL DEFAULT false,
  spent_ms int,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, exam_question_id)
);
CREATE TABLE attempt_marks (
  attempt_id uuid NOT NULL,
  exam_question_id uuid NOT NULL,
  is_correct boolean NOT NULL,
  PRIMARY KEY (attempt_id, exam_question_id),
  FOREIGN KEY (attempt_id, exam_question_id) REFERENCES attempt_answers ON DELETE CASCADE
);
CREATE TABLE attempt_events (
  id uuid PRIMARY KEY DEFAULT new_id(),
  attempt_id uuid NOT NULL REFERENCES attempts ON DELETE CASCADE,
  kind text NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempt_events_attempt ON attempt_events (attempt_id);

-- Grades are append-only: a correction is a new row with a reason ------------
CREATE TABLE grade_entries (
  id uuid PRIMARY KEY DEFAULT new_id(),
  submission_id uuid REFERENCES submissions,
  attempt_id uuid REFERENCES attempts,
  revision int NOT NULL DEFAULT 1,
  score numeric(6,2) NOT NULL CHECK (score >= 0),
  max_score numeric(6,2) NOT NULL CHECK (max_score > 0),
  note text NOT NULL DEFAULT '',
  reason text,
  graded_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(submission_id, attempt_id) = 1),
  CHECK (score <= max_score),
  CHECK (revision = 1 OR length(trim(coalesce(reason, ''))) > 0),
  UNIQUE (submission_id, revision),
  UNIQUE (attempt_id, revision)
);
CREATE FUNCTION number_grade() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Lock the parent so two teachers grading at once get two revisions, not one lost grade.
  PERFORM 1 FROM submissions WHERE id = NEW.submission_id FOR UPDATE;
  PERFORM 1 FROM attempts WHERE id = NEW.attempt_id FOR UPDATE;
  SELECT coalesce(max(revision), 0) + 1 INTO NEW.revision FROM grade_entries
   WHERE submission_id = NEW.submission_id OR attempt_id = NEW.attempt_id;
  RETURN NEW;
END $$;
CREATE TRIGGER grade_entries_number BEFORE INSERT ON grade_entries FOR EACH ROW EXECUTE FUNCTION number_grade();
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Only an admin deleting a whole attempt sets this, for that one transaction.
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'grade_entries' AND current_setting('app.purge', true) = 'on' AND current_user <> 'akurat_app' THEN RETURN OLD; END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER grade_entries_append_only BEFORE UPDATE OR DELETE ON grade_entries FOR EACH ROW EXECUTE FUNCTION refuse_change();

-- Chat, notices, files, log ---------------------------------------------------
CREATE TABLE class_messages (
  id uuid PRIMARY KEY DEFAULT new_id(),
  class_id uuid NOT NULL REFERENCES classes,
  sender_id uuid NOT NULL REFERENCES users,
  body text NOT NULL DEFAULT '',
  media jsonb NOT NULL DEFAULT '[]',
  reply_to uuid,
  assignment_id uuid REFERENCES assignments,
  material_id uuid REFERENCES materials,
  exam_id uuid REFERENCES exams,
  pinned_by uuid REFERENCES users,
  pinned_at timestamptz,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  UNIQUE (class_id, id),
  FOREIGN KEY (class_id, reply_to) REFERENCES class_messages (class_id, id),
  CHECK (length(trim(body)) > 0 OR jsonb_array_length(media) > 0),
  CHECK (num_nonnulls(assignment_id, material_id, exam_id) <= 1)
);
CREATE INDEX class_messages_recent ON class_messages (class_id, created_at DESC);
CREATE TABLE direct_messages (
  id uuid PRIMARY KEY DEFAULT new_id(),
  sender_id uuid NOT NULL REFERENCES users,
  receiver_id uuid NOT NULL REFERENCES users,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (sender_id <> receiver_id)
);
CREATE INDEX direct_messages_inbox ON direct_messages (receiver_id, created_at DESC);
CREATE INDEX direct_messages_sent ON direct_messages (sender_id, created_at DESC);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT new_id(),
  user_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT '',
  dedupe_key text,
  legacy_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);
CREATE TABLE media (
  id uuid PRIMARY KEY DEFAULT new_id(),
  owner_id uuid NOT NULL REFERENCES users,
  path text NOT NULL UNIQUE,
  mime text NOT NULL,
  bytes int NOT NULL CHECK (bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT new_id(),
  actor_id uuid REFERENCES users,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_recent ON audit_events (created_at DESC);
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION refuse_change();

-- What the screens read --------------------------------------------------------
-- These are functions, not views, because PostgreSQL 14 runs a view with its owner's rights.
CREATE FUNCTION current_grades() RETURNS TABLE (id uuid, submission_id uuid, attempt_id uuid, revision int, score numeric, max_score numeric,
  percent numeric, note text, reason text, graded_by uuid, created_at timestamptz) LANGUAGE sql STABLE AS $$
  SELECT DISTINCT ON (g.submission_id, g.attempt_id) g.id, g.submission_id, g.attempt_id, g.revision, g.score, g.max_score,
         round(g.score / g.max_score * 100), g.note, g.reason, g.graded_by, g.created_at
    FROM grade_entries g ORDER BY g.submission_id, g.attempt_id, g.revision DESC $$;
CREATE FUNCTION week_items() RETURNS TABLE (class_id uuid, kind text, id uuid, title text, at timestamptz) LANGUAGE sql STABLE AS $$
  SELECT a.class_id, 'assignment', a.id, a.title, a.due_at FROM assignments a
   WHERE a.status = 'published' AND a.archived_at IS NULL AND a.due_at IS NOT NULL
  UNION ALL SELECT e.class_id, 'exam', e.id, e.title, e.opens_at FROM exams e WHERE e.status <> 'draft' AND e.opens_at IS NOT NULL
  UNION ALL SELECT c.class_id, c.kind::text, c.id, c.title, c.starts_at FROM class_activities c WHERE c.archived_at IS NULL $$;

-- Who may see what ---------------------------------------------------------------
CREATE FUNCTION me() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION my_role() RETURNS user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT role FROM users WHERE id = me() AND is_active $$;
CREATE FUNCTION in_class(c uuid, r class_role DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT EXISTS (SELECT 1 FROM class_members WHERE class_id = c AND user_id = me() AND left_at IS NULL AND (r IS NULL OR role = r)) $$;
CREATE FUNCTION my_schools() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT school_id FROM school_teachers WHERE user_id = me() AND left_at IS NULL $$;
CREATE FUNCTION assignment_class(a uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT class_id FROM assignments WHERE id = a $$;
CREATE FUNCTION exam_class(e uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT class_id FROM exams WHERE id = e $$;
CREATE FUNCTION exam_released(e uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT results_released_at IS NOT NULL FROM exams WHERE id = e $$;

ALTER TABLE questions             ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_answers      ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_reviews      ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes               ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_messages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions           ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_codes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_questions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_question_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_answers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_marks         ENABLE ROW LEVEL SECURITY;
ALTER TABLE grade_entries         ENABLE ROW LEVEL SECURITY;

CREATE POLICY see ON questions FOR SELECT USING (my_role() = 'admin' OR (my_role() = 'teacher'
  AND (scope = 'global' OR created_by = me() OR school_id IN (SELECT my_schools()))));
CREATE POLICY add ON questions FOR INSERT WITH CHECK (my_role() = 'admin' OR (my_role() = 'teacher' AND scope = 'school'
  AND created_by = me() AND (school_id IS NULL OR school_id IN (SELECT my_schools()))));
CREATE POLICY edit ON questions FOR UPDATE USING (my_role() = 'admin' OR (scope = 'school' AND created_by = me()))
  WITH CHECK (my_role() = 'admin' OR (scope = 'school' AND created_by = me() AND (school_id IS NULL OR school_id IN (SELECT my_schools()))));
CREATE POLICY see ON question_answers FOR SELECT USING (EXISTS (SELECT 1 FROM questions q WHERE q.id = question_id));
CREATE POLICY own ON question_answers FOR ALL USING (EXISTS (SELECT 1 FROM questions q WHERE q.id = question_id
  AND (my_role() = 'admin' OR (q.scope = 'school' AND q.created_by = me()))));
CREATE POLICY see ON question_reviews FOR SELECT USING (my_role() = 'admin' OR requested_by = me());
CREATE POLICY ask ON question_reviews FOR INSERT WITH CHECK (requested_by = me() AND status = 'pending'
  AND EXISTS (SELECT 1 FROM questions q WHERE q.id = question_id AND q.created_by = me() AND q.scope = 'school'));
CREATE POLICY withdraw ON question_reviews FOR UPDATE USING (my_role() = 'admin' OR (requested_by = me() AND status = 'pending'))
  WITH CHECK (my_role() = 'admin' OR (requested_by = me() AND status = 'withdrawn'));
CREATE POLICY see ON classes FOR SELECT USING (my_role() = 'admin' OR in_class(id));
CREATE POLICY see ON class_messages FOR SELECT USING (in_class(class_id));
CREATE POLICY send ON class_messages FOR INSERT WITH CHECK (sender_id = me() AND in_class(class_id) AND (pinned_at IS NULL OR in_class(class_id, 'teacher')));
CREATE POLICY pin ON class_messages FOR UPDATE USING (in_class(class_id, 'teacher'));
CREATE POLICY see ON assignments FOR SELECT USING (in_class(class_id, 'teacher') OR (status = 'published' AND in_class(class_id)));
CREATE POLICY manage ON assignments FOR ALL USING (in_class(class_id, 'teacher'));
CREATE POLICY see ON submissions FOR SELECT USING (student_id = me() OR in_class(assignment_class(assignment_id), 'teacher'));
CREATE POLICY hand_in ON submissions FOR INSERT WITH CHECK (student_id = me() AND in_class(assignment_class(assignment_id), 'student'));
CREATE POLICY see ON exams FOR SELECT USING (in_class(class_id, 'teacher') OR (status <> 'draft' AND in_class(class_id)));
CREATE POLICY manage ON exams FOR ALL USING (in_class(class_id, 'teacher'));
CREATE POLICY manage ON exam_codes FOR ALL USING (in_class(exam_class(exam_id), 'teacher'));
CREATE POLICY manage ON exam_questions FOR ALL USING (in_class(exam_class(exam_id), 'teacher'));
CREATE POLICY manage ON exam_question_answers FOR ALL USING (EXISTS (SELECT 1 FROM exam_questions q WHERE q.id = exam_question_id));
CREATE POLICY see ON attempts FOR SELECT USING (student_id = me() OR in_class(exam_class(exam_id), 'teacher'));
CREATE POLICY see ON attempt_answers FOR SELECT USING (EXISTS (SELECT 1 FROM attempts a WHERE a.id = attempt_id));
CREATE POLICY see ON attempt_marks FOR SELECT USING (EXISTS (SELECT 1 FROM attempts a WHERE a.id = attempt_id
  AND (in_class(exam_class(a.exam_id), 'teacher') OR exam_released(a.exam_id))));
CREATE POLICY see ON grade_entries FOR SELECT USING (
  EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id)
  OR EXISTS (SELECT 1 FROM attempts a WHERE a.id = attempt_id AND (in_class(exam_class(a.exam_id), 'teacher') OR exam_released(a.exam_id))));
CREATE POLICY grade ON grade_entries FOR INSERT WITH CHECK (graded_by = me() AND (
  EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND in_class(assignment_class(s.assignment_id), 'teacher'))
  OR EXISTS (SELECT 1 FROM attempts a WHERE a.id = attempt_id AND in_class(exam_class(a.exam_id), 'teacher'))));

ALTER TABLE direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_notes   ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON direct_messages FOR SELECT USING (me() IN (sender_id, receiver_id));
CREATE POLICY send ON direct_messages FOR INSERT WITH CHECK (sender_id = me());
CREATE POLICY read ON direct_messages FOR UPDATE USING (receiver_id = me());
CREATE FUNCTION teaches(s uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT EXISTS (SELECT 1 FROM class_members t JOIN class_members m USING (class_id)
     WHERE t.user_id = me() AND t.role = 'teacher' AND t.left_at IS NULL AND m.user_id = s AND m.role = 'student') $$;
CREATE POLICY see ON student_notes FOR SELECT USING (author_id = me() OR (author_id IS NULL AND teaches(student_id)));
CREATE POLICY own ON student_notes FOR ALL USING (author_id = me()) WITH CHECK (author_id = me() AND teaches(student_id));

-- Rows that belong to one person only.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['notifications', 'study_plan_items', 'practice_attempts', 'material_reads'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own ON %I FOR ALL USING (user_id = me()) WITH CHECK (user_id = me())', t);
  END LOOP;
END $$;
