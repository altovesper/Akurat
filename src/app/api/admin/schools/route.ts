import type { NextRequest } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { asServer } from '@/server/db';
import { respond } from '@/server/respond';
import { schoolChanges, schoolList } from '@/server/schools';
import { Refused, type Person } from '@/server/session';

export const dynamic = 'force-dynamic';

const adminOnly = (person: Person) => {
  if (person.role !== 'admin') throw new Refused('Bagian ini hanya untuk admin.', 403);
};

export const GET = (req: NextRequest) =>
  respond(req, async (person) => {
    adminOnly(person);
    return schoolList();
  });

export const POST = (req: NextRequest) =>
  respond(req, async (person) => {
    adminOnly(person);
    const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(input.action ?? '');
    const change = Object.prototype.hasOwnProperty.call(schoolChanges, name) ? schoolChanges[name] : undefined;
    if (!change) throw new Refused('Perintah ini tidak dikenal.', 404);
    const { target, detail } = await asServer((sql) => change(sql, input));
    await adminDb.collection('audit_logs').add({
      actorId: person.uid,
      actorRole: 'admin',
      action: `school_${name}`,
      targetId: target,
      targetType: name === 'place' ? 'user' : 'school',
      details: detail,
      timestamp: new Date(),
    });
    return schoolList();
  });
