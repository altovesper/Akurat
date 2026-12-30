import { NextRequest, NextResponse } from 'next/server';
import { Refused, signedIn, type Person } from './session';

/** Turns refusals into messages for the screen and hides everything else behind one sentence. */
export async function answer(work: () => Promise<unknown>): Promise<NextResponse> {
  try {
    return NextResponse.json(await work(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Refused) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[classroom]', error);
    return NextResponse.json({ error: 'Ada gangguan di server. Isianmu masih ada, coba lagi sebentar.' }, { status: 500 });
  }
}

export const respond = (req: NextRequest, work: (person: Person) => Promise<unknown>) => answer(async () => work(await signedIn(req)));
