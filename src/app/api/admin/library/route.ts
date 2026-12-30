import type { NextRequest } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { asServer } from '@/server/db';
import { libraryChanges, libraryMaterials, libraryQuestions } from '@/server/library';
import { respond } from '@/server/respond';
import { Refused, type Person } from '@/server/session';

export const dynamic = 'force-dynamic';

const adminOnly = (person: Person) => {
  if (person.role !== 'admin') throw new Refused('Bagian ini hanya untuk admin.', 403);
};

export const GET = (req: NextRequest) =>
  respond(req, async (person) => {
    adminOnly(person);
    return req.nextUrl.searchParams.get('kind') === 'materials' ? libraryMaterials() : libraryQuestions();
  });

export const POST = (req: NextRequest) =>
  respond(req, async (person) => {
    adminOnly(person);
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(input.action ?? '');
    const change = Object.prototype.hasOwnProperty.call(libraryChanges, name) ? libraryChanges[name] : undefined;
    if (!change) throw new Refused('Perintah ini tidak dikenal.', 404);
    const done = await asServer((sql) => change(sql, input, person));
    await adminDb.collection('audit_logs').add({ actorId: person.uid, actorRole: 'admin', action: done.log, targetId: done.target, targetType: done.type, details: done.detail, timestamp: new Date() });
    return { ok: true };
  });
