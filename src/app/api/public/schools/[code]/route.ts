import type { NextRequest } from 'next/server';
import { clientIpFrom } from '@/lib/certificate-verify';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { asServer } from '@/server/db';
import { answer } from '@/server/respond';
import { schoolByCode } from '@/server/schools';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Tells someone who is signing up as a teacher which school a code belongs to. */
export const GET = (req: NextRequest, { params }: { params: { code: string } }) =>
  answer(async () => {
    const limit = await consumeRateLimit(`school_code:${clientIpFrom(req.headers)}`, 30, 10 * 60_000);
    if (!limit.allowed) throw new Refused('Terlalu banyak mencoba kode. Tunggu beberapa menit, lalu coba lagi.', 429);
    const school = await asServer((sql) => schoolByCode(sql, params.code));
    return { school: school ? { name: school.name, city: school.city } : null };
  });
