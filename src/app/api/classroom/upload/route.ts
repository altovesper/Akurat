import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import type { NextRequest } from 'next/server';
import { checkImage } from '@/lib/image-validate';
import { consumeRateLimit } from '@/lib/rate-limit-server';
import { asServer } from '@/server/db';
import { respond } from '@/server/respond';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;
const FOLDER = path.join(process.cwd(), 'uploads', 'content');

export const POST = (req: NextRequest) =>
  respond(req, async (person) => {
    const limit = await consumeRateLimit(`upload:${person.uid}`, person.role === 'student' ? 60 : 600, 60 * 60_000);
    if (!limit.allowed) throw new Refused('Terlalu banyak mengunggah gambar. Coba lagi nanti.', 429);
    const file = (await req.formData()).get('file');
    if (!(file instanceof File)) throw new Refused('Pilih gambarnya dulu.');
    if (file.size > MAX_BYTES) throw new Refused('Gambarnya terlalu besar, paling besar 5 MB.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const image = checkImage(bytes, ['jpeg', 'png', 'webp', 'gif'], 'Gambar');
    if (image.ok === false) throw new Refused(image.error);
    const name = `${randomUUID()}.${image.extension}`;
    await mkdir(FOLDER, { recursive: true });
    await writeFile(path.join(FOLDER, name), bytes);
    await asServer((sql) => sql('INSERT INTO media (owner_id, path, mime, bytes) VALUES ($1, $2, $3, $4)', [person.id, `content/${name}`, image.mime, bytes.length]));
    return { url: `/api/files/content/${name}` };
  });
