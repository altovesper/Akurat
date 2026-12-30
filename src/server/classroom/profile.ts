import { asServer, asUser } from '../db';
import { address, flag, list, maybeId, text, whole, type Input } from '../input';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { placeTeacher, schoolByCode, WRONG_CODE } from '../schools';
import { Refused, type Person } from '../session';

export const profileActions = {
  'profile.save': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const profile = { school: text(input.school, 'Sekolah', 120, true), city: text(input.city, 'Kota', 80, true), grade: text(input.grade, 'Kelas', 20, true) };
      await sql('UPDATE users SET display_name = $1, profile = profile || $2, updated_at = now() WHERE id = me()', [text(input.name, 'Nama', 80), JSON.stringify(profile)]);
      return {};
    }),
  'school.join': async (person: Person, input: Input) => {
    if (person.role !== 'teacher') throw new Refused('Bagian ini hanya untuk guru.', 403);
    const limit = await consumeRateLimit(`school_join:${person.uid}`, 15, 10 * 60_000);
    if (!limit.allowed) throw new Refused('Terlalu banyak mencoba kode. Tunggu beberapa menit, lalu coba lagi.', 429);
    return asServer(async (sql) => {
      const school = await schoolByCode(sql, input.code);
      if (!school) throw new Refused(WRONG_CODE, 404);
      if (await sql.one('SELECT 1 FROM school_teachers WHERE user_id = $1 AND left_at IS NULL', [person.id])) throw new Refused('Kamu sudah terdaftar di sebuah sekolah. Kalau pindah, hubungi admin AKURAT.', 409);
      await placeTeacher(sql, person.id, school.id);
      return { name: school.name };
    });
  },
  'profile.photo': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      await sql('UPDATE users SET photo_url = $1, updated_at = now() WHERE id = me()', [input.url ? address(input.url, 'Foto') : null]);
      return {};
    }),
  'profile.preferences': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      const next: Record<string, unknown> = {};
      if ('notifications' in input) next.notifications = flag(input.notifications);
      if ('dailyGoal' in input) next.dailyGoal = whole(input.dailyGoal, 'Target harian', 5, 300);
      if ('selectedTopics' in input) next.selectedTopics = list(input.selectedTopics).map(String).slice(0, 20);
      if ('onboardingComplete' in input) next.onboardingComplete = flag(input.onboardingComplete);
      await sql('UPDATE users SET preferences = preferences || $1, updated_at = now() WHERE id = me()', [JSON.stringify(next)]);
      return {};
    }),
  'profile.examIntro': (person: Person) =>
    asUser(person.id, async (sql) => {
      await sql('UPDATE users SET exam_intro_seen_at = coalesce(exam_intro_seen_at, now()) WHERE id = me()');
      return {};
    }),
  'notices.read': (person: Person, input: Input) =>
    asUser(person.id, async (sql) => {
      await sql('UPDATE notifications SET read_at = now() WHERE read_at IS NULL AND ($1::uuid IS NULL OR id = $1)', [maybeId(input.id)]);
      return {};
    }),
};
