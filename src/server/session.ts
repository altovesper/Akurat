import type { NextRequest } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '@/lib/firebase-admin';
import { pool } from '@/lib/pg-firestore';

export interface Person {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: 'student' | 'teacher' | 'admin';
  authTime: number;
}

/** A message meant for the person using the app. Anything else becomes a plain server error. */
export class Refused extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function signedToken(req: NextRequest): Promise<DecodedIdToken> {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) throw new Refused('Masuk dulu untuk membuka halaman ini.', 401);
  return adminAuth.verifyIdToken(header.slice(7)).catch(() => {
    throw new Refused('Sesimu sudah berakhir. Masuk lagi, ya.', 401);
  });
}

export async function signedIn(req: NextRequest): Promise<Person> {
  const token = await signedToken(req);
  const { rows } = await pool.query<{ id: string; email: string; name: string; role: Person['role']; is_active: boolean }>(
    'SELECT id, email, display_name AS name, role, is_active FROM users WHERE auth_uid = $1',
    [token.uid],
  );
  if (!rows[0]) throw new Refused('Akun ini belum punya data sekolah.', 404);
  if (!rows[0].is_active) throw new Refused('Akunmu sedang dinonaktifkan. Hubungi administrator sekolah.', 403);
  const { id, email, name, role } = rows[0];
  return { id, email, name, role, uid: token.uid, authTime: token.auth_time ?? 0 };
}
