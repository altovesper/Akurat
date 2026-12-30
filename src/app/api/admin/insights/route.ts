import type { NextRequest } from 'next/server';
import { respond } from '@/server/respond';
import { Refused } from '@/server/session';
import { examInsights, overview, schoolInsights } from '@/server/insights';

export const dynamic = 'force-dynamic';

/** Reading every answer is heavy, and nobody needs these figures fresher than a minute. */
const KEEP_MS = 60_000;
const kept = new Map<string, { at: number; value: Promise<unknown> }>();

const UUID = /^[0-9a-f-]{36}$/i;

/** GET /api/admin/insights?scope=home&days=30 | scope=school&exam=<id> | scope=exam&exam=<id> */
export const GET = (req: NextRequest) =>
  respond(req, async (person) => {
    if (person.role !== 'admin') throw new Refused('Bagian ini hanya untuk admin.', 403);
    const params = new URL(req.url).searchParams;
    const scope = params.get('scope') ?? 'home';
    const exam = params.get('exam') || undefined;
    const days = [7, 30, 90].includes(Number(params.get('days'))) ? Number(params.get('days')) : 30;
    if (scope === 'home') return overview(days);
    if (scope !== 'school' && scope !== 'exam') throw new Refused('Bagian statistik ini tidak dikenal.', 404);
    if (exam && (scope === 'school' ? !UUID.test(exam) : exam.length > 80)) throw new Refused('Ujiannya tidak ditemukan.', 404);

    const key = `${scope}:${exam ?? ''}`;
    const known = kept.get(key);
    if (known && Date.now() - known.at < KEEP_MS) return known.value;
    const value = scope === 'school' ? schoolInsights(exam) : examInsights(exam);
    if (kept.size > 60) kept.clear();
    kept.set(key, { at: Date.now(), value });
    value.catch(() => kept.delete(key));
    return value;
  });
