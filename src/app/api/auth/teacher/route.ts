import type { NextRequest } from 'next/server';
import { setUserRoleClaim } from '@/lib/firebase-admin';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { asServer } from '@/server/db';
import { text } from '@/server/input';
import { answer } from '@/server/respond';
import { placeTeacher, schoolByCode, WRONG_CODE } from '@/server/schools';
import { Refused, signedToken } from '@/server/session';

export const dynamic = 'force-dynamic';

/**
 * Makes the signed-in account a teacher. The school code is the only proof needed.
 * A student account that already joined a class or handed something in stays a student.
 */
export const POST = (req: NextRequest) =>
  answer(async () => {
    const token = await signedToken(req);
    const limit = await consumeRateLimit(`school_join:${token.uid}`, 15, 10 * 60_000);
    if (!limit.allowed) throw new Refused('Terlalu banyak mencoba kode. Tunggu beberapa menit, lalu coba lagi.', 429);
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = token.email;
    if (!email) throw new Refused('Akun ini belum punya email.');
    const name = text(input.name || token.name || email.split('@')[0], 'Nama', 80);

    const school = await asServer(async (sql) => {
      const place = await schoolByCode(sql, input.code);
      if (!place) throw new Refused(WRONG_CODE, 404);
      const known = await sql.one<{ id: string; role: string; is_active: boolean }>('SELECT id, role, is_active FROM users WHERE auth_uid = $1 FOR UPDATE', [token.uid]);
      if (known && !known.is_active) throw new Refused('Akunmu sedang dinonaktifkan. Hubungi administrator sekolah.', 403);
      if (known?.role === 'admin') throw new Refused('Akun admin tidak perlu kode sekolah.', 409);
      if (known?.role === 'student') {
        const used = await sql.one(
          `SELECT 1 FROM class_members WHERE user_id = $1 UNION ALL SELECT 1 FROM attempts WHERE student_id = $1
           UNION ALL SELECT 1 FROM submissions WHERE student_id = $1 LIMIT 1`,
          [known.id],
        );
        if (used) throw new Refused('Akun ini sudah dipakai sebagai siswa. Daftar sebagai guru dengan email lain, ya.', 409);
        await sql(`UPDATE users SET role = 'teacher', updated_at = now() WHERE id = $1`, [known.id]);
      }
      let userId = known?.id;
      if (!userId) {
        if (await sql.one('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email])) throw new Refused('Email ini sudah dipakai akun lain. Masuk dengan akun itu.', 409);
        const row = await sql.one<{ id: string }>(
          `INSERT INTO users (auth_uid, email, display_name, role, google_photo_url, preferences, last_login_at) VALUES ($1, $2, $3, 'teacher', $4, '{"notifications": true}', now()) RETURNING id`,
          [token.uid, email, name, token.picture ?? null],
        );
        userId = row!.id;
      }
      await placeTeacher(sql, userId, place.id);
      return place;
    });
    await setUserRoleClaim(token.uid, 'teacher');
    return { school: { name: school.name, city: school.city } };
  });
