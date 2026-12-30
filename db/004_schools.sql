-- A school has one code. Teachers use it to join, and admins can replace it at any time.
CREATE FUNCTION new_school_code() RETURNS text LANGUAGE sql VOLATILE AS
  $$ SELECT string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') FROM generate_series(1, 8) $$;

ALTER TABLE schools ADD COLUMN join_code text;
UPDATE schools SET join_code = new_school_code();
ALTER TABLE schools ALTER COLUMN join_code SET NOT NULL, ADD CONSTRAINT schools_join_code_key UNIQUE (join_code), ADD CONSTRAINT schools_join_code_shape CHECK (join_code ~ '^[A-Z0-9]{8}$');
DROP FUNCTION new_school_code();

CREATE UNIQUE INDEX schools_name_key ON schools (lower(name), lower(coalesce(city, ''))) WHERE archived_at IS NULL;
-- A teacher belongs to one school at a time. Earlier schools stay in the list with the day they left.
CREATE UNIQUE INDEX school_teachers_one ON school_teachers (user_id) WHERE left_at IS NULL;

-- Codes are only read by the server itself, never by a query that runs as the signed-in person.
REVOKE SELECT, INSERT, UPDATE, DELETE ON schools FROM akurat_app;
GRANT SELECT (id, name, city, archived_at) ON schools TO akurat_app;
REVOKE INSERT, UPDATE, DELETE ON school_teachers FROM akurat_app;
