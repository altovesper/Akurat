import type { NextRequest } from 'next/server';
import { workspace } from '@/server/classroom/workspace';
import { respond } from '@/server/respond';

export const dynamic = 'force-dynamic';

export const GET = (req: NextRequest) => respond(req, workspace);
