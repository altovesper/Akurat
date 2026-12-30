import type { NextRequest } from 'next/server';
import { examOffice, examResults } from '@/server/exam-office';
import { respond } from '@/server/respond';
import { Refused } from '@/server/session';

export const dynamic = 'force-dynamic';

/** GET: who is in an exam right now, or with ?results the finished attempts (of one exam with ?exam=). */
export const GET = (req: NextRequest) =>
  respond(req, async (person) => {
    if (person.role !== 'admin') throw new Refused('Bagian ini hanya untuk admin.', 403);
    const q = req.nextUrl.searchParams;
    return q.has('results') ? examResults(q.get('exam')) : examOffice();
  });
