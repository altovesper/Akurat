import { identityCheck } from '@/lib/exam-identity';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/exam-users — list all exam users with pagination
 */
export async function GET(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);

  // ?q= searches every participant by name, email, institution or ID number.
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  if (q) {
    if (q.length > 80) return NextResponse.json({ users: [], total: 0 });
    try {
      const snap = await adminDb.collection('exam_users').limit(5000).get();
      const scored = snap.docs
        .map((doc) => {
          const d = doc.data() as Record<string, unknown>;
          const name = String(d.displayName ?? '');
          const email = String(d.email ?? '');
          const haystack = `${name} ${email} ${d.institution ?? ''} ${d.identityNumber ?? ''}`.toLowerCase();
          if (!haystack.includes(q)) return null;
          // Names that start with the query come first, then emails, then the rest.
          const rank = name.toLowerCase().startsWith(q) ? 0 : email.toLowerCase().startsWith(q) ? 1 : 2;
          return {
            rank,
            user: {
              id: doc.id,
              displayName: name,
              email,
              institution: String(d.institution ?? ''),
              tokenBalance: Number(d.tokenBalance ?? 0),
              verificationStatus: identityCheck(d),
              photoURL: typeof d.photoURL === 'string' ? d.photoURL : null,
            },
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.rank - b.rank || a.user.displayName.localeCompare(b.user.displayName, 'id'));
      return NextResponse.json({ users: scored.slice(0, 8).map((s) => s.user), total: scored.length });
    } catch (err) {
      console.error('Admin exam-users search error:', err);
      return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
    }
  }

  const status = url.searchParams.get('status'); // verification status filter
  const limitParam = parseInt(url.searchParams.get('limit') ?? '50', 10);
  const limit = Math.min(Math.max(limitParam, 1), 5000);

  try {
    let query: FirebaseFirestore.Query = adminDb.collection('exam_users');

    // Waiting is worked out from the details, so both undecided states are read before narrowing down.
    if (status === 'verified' || status === 'rejected') query = query.where('verificationStatus', '==', status);
    else if (status === 'pending' || status === 'unverified') query = query.where('verificationStatus', 'in', ['pending', 'unverified']);

    const snap = await query.limit(limit).get();

    const all: Record<string, unknown>[] = snap.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      return { id: doc.id, ...data, verificationStatus: identityCheck(data) };
    });
    const users = ['pending', 'unverified'].includes(status ?? '') ? all.filter((u) => u.verificationStatus === status) : all;

    // Sort in memory to handle documents without createdAt
    users.sort((a, b) => {
      const aTime = (a.createdAt as { _seconds?: number })?._seconds ?? 0;
      const bTime = (b.createdAt as { _seconds?: number })?._seconds ?? 0;
      return bTime - aTime;
    });

    return NextResponse.json({ users, total: users.length });
  } catch (err) {
    console.error('Admin exam-users list error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
