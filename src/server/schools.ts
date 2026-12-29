import { randomInt } from 'crypto';
import { asServer, type Sql } from './db';
import { id, text, type Input } from './input';
import { Refused } from './session';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export interface School {
  id: string;
  name: string;
  city: string | null;
}
export interface SchoolRow extends School {
  code: string;
  archived: boolean;
  classes: number;
  students: number;
}
export interface SchoolTeacher {
  id: string;
  name: string;
  email: string;
  active: boolean;
  schoolId: string | null;
  joinedAt: string | null;
  classes: number;
}

export const tidyCode = (value: unknown) => String(value ?? '').replace(/[\s-]/g, '').toUpperCase();

export async function schoolByCode(sql: Sql, value: unknown): Promise<School | undefined> {
  const code = tidyCode(value);
  if (!/^[A-Z0-9]{8}$/.test(code)) return undefined;
  return sql.one<{ id: string; name: string; city: string | null }>('SELECT id, name, city FROM schools WHERE join_code = $1 AND archived_at IS NULL', [code]);
}

/** Puts a teacher in a school. Classes and questions that had no school yet come along. */
export async function placeTeacher(sql: Sql, userId: string, schoolId: string): Promise<void> {
  await sql('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
  await sql('UPDATE school_teachers SET left_at = now() WHERE user_id = $1 AND left_at IS NULL AND school_id <> $2', [userId, schoolId]);
  await sql(
    `INSERT INTO school_teachers (school_id, user_id) VALUES ($1, $2)
     ON CONFLICT (school_id, user_id) DO UPDATE SET joined_at = CASE WHEN school_teachers.left_at IS NULL THEN school_teachers.joined_at ELSE now() END, left_at = NULL`,
    [schoolId, userId],
  );
  await sql(`UPDATE classes SET school_id = $1 WHERE school_id IS NULL AND id IN (SELECT class_id FROM class_members WHERE user_id = $2 AND role = 'teacher')`, [schoolId, userId]);
  await sql(`UPDATE questions SET school_id = $1 WHERE school_id IS NULL AND scope = 'school' AND created_by = $2`, [schoolId, userId]);
}

export const WRONG_CODE = 'Kode sekolah itu tidak ditemukan. Cek lagi hurufnya, atau tanya admin AKURAT.';

/** Everything the admin page shows. */
export const schoolList = () =>
  asServer(async (sql) => ({
    schools: await sql<SchoolRow & Record<string, unknown>>(
      `SELECT s.id, s.name, s.city, s.join_code AS code, s.archived_at IS NOT NULL AS archived,
              (SELECT count(*)::int FROM classes c WHERE c.school_id = s.id AND c.archived_at IS NULL) AS classes,
              (SELECT count(DISTINCT m.user_id)::int FROM classes c JOIN class_members m ON m.class_id = c.id AND m.role = 'student' AND m.left_at IS NULL WHERE c.school_id = s.id AND c.archived_at IS NULL) AS students
         FROM schools s ORDER BY s.archived_at IS NOT NULL, s.name, s.city`,
    ),
    teachers: await sql<SchoolTeacher & Record<string, unknown>>(
      `SELECT u.id, u.display_name AS name, u.email, u.is_active AS active, t.school_id AS "schoolId", t.joined_at AS "joinedAt",
              (SELECT count(*)::int FROM class_members m JOIN classes c ON c.id = m.class_id WHERE m.user_id = u.id AND m.role = 'teacher' AND m.left_at IS NULL AND c.archived_at IS NULL) AS classes
         FROM users u LEFT JOIN school_teachers t ON t.user_id = u.id AND t.left_at IS NULL WHERE u.role = 'teacher' AND u.email NOT LIKE '%@akurat.invalid' ORDER BY u.display_name`,
    ),
  }));

async function freshCode(sql: Sql): Promise<string> {
  for (;;) {
    const code = newCode();
    if (!(await sql.one('SELECT 1 FROM schools WHERE join_code = $1', [code]))) return code;
  }
}
async function freeName(sql: Sql, name: string, city: string, except: string | null): Promise<void> {
  const taken = await sql.one(`SELECT 1 FROM schools WHERE archived_at IS NULL AND lower(name) = lower($1) AND lower(coalesce(city, '')) = lower($2) AND ($3::uuid IS NULL OR id <> $3)`, [name, city, except]);
  if (taken) throw new Refused('Sekolah dengan nama dan kota itu sudah ada.', 409);
}

type Change = (sql: Sql, input: Input) => Promise<{ target: string; detail: Record<string, unknown> }>;
const found = <T>(row: T | undefined): T => {
  if (!row) throw new Refused('Sekolah ini tidak ditemukan.', 404);
  return row;
};

export const schoolChanges: Record<string, Change> = {
  async create(sql, input) {
    const name = text(input.name, 'Nama sekolah', 120);
    const city = text(input.city, 'Kota', 80, true);
    await freeName(sql, name, city, null);
    const row = await sql.one<{ id: string }>('INSERT INTO schools (name, city, join_code) VALUES ($1, nullif($2, \'\'), $3) RETURNING id', [name, city, await freshCode(sql)]);
    return { target: row!.id, detail: { name, city } };
  },
  async rename(sql, input) {
    const target = id(input.id, 'Sekolah');
    const name = text(input.name, 'Nama sekolah', 120);
    const city = text(input.city, 'Kota', 80, true);
    await freeName(sql, name, city, target);
    found(await sql.one('UPDATE schools SET name = $2, city = nullif($3, \'\') WHERE id = $1 RETURNING id', [target, name, city]));
    return { target, detail: { name, city } };
  },
  async renewCode(sql, input) {
    const target = id(input.id, 'Sekolah');
    found(await sql.one('UPDATE schools SET join_code = $2 WHERE id = $1 RETURNING id', [target, await freshCode(sql)]));
    return { target, detail: {} };
  },
  async archive(sql, input) {
    const target = id(input.id, 'Sekolah');
    if (await sql.one('SELECT 1 FROM school_teachers WHERE school_id = $1 AND left_at IS NULL', [target])) throw new Refused('Masih ada guru di sekolah ini. Pindahkan gurunya dulu.', 409);
    found(await sql.one('UPDATE schools SET archived_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING id', [target]));
    return { target, detail: {} };
  },
  async restore(sql, input) {
    const target = id(input.id, 'Sekolah');
    const row = found(await sql.one<{ name: string; city: string | null }>('SELECT name, city FROM schools WHERE id = $1', [target]));
    await freeName(sql, row.name, row.city ?? '', target);
    await sql('UPDATE schools SET archived_at = NULL WHERE id = $1', [target]);
    return { target, detail: {} };
  },
  /** Moves a teacher to another school, or out of one when no school is given. */
  async place(sql, input) {
    const teacher = id(input.teacherId, 'Guru');
    if (!(await sql.one(`SELECT 1 FROM users WHERE id = $1 AND role = 'teacher'`, [teacher]))) throw new Refused('Guru ini tidak ditemukan.', 404);
    if (!input.schoolId) {
      await sql('UPDATE school_teachers SET left_at = now() WHERE user_id = $1 AND left_at IS NULL', [teacher]);
      return { target: teacher, detail: { schoolId: null } };
    }
    const school = id(input.schoolId, 'Sekolah');
    found(await sql.one('SELECT 1 FROM schools WHERE id = $1 AND archived_at IS NULL', [school]));
    await placeTeacher(sql, teacher, school);
    return { target: teacher, detail: { schoolId: school } };
  },
};
