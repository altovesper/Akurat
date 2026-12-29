import type { NextRequest } from 'next/server';
import { findAction, findView } from '@/server/classroom';
import { respond } from '@/server/respond';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

type Context = { params: { name: string } };

export const GET = (req: NextRequest, { params }: Context) =>
  respond(req, (person) => {
    const view = findView(params.name);
    if (!view) throw new Refused('Halaman ini tidak ditemukan.', 404);
    return view(person, Object.fromEntries(req.nextUrl.searchParams));
  });

export const POST = (req: NextRequest, { params }: Context) =>
  respond(req, async (person) => {
    const action = findAction(params.name);
    if (!action) throw new Refused('Perintah ini tidak dikenal.', 404);
    const input = await req.json().catch(() => ({}));
    return action(person, input && typeof input === 'object' ? input : {});
  });
