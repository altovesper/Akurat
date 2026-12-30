import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth-helpers';
import { adminEmailStatus, sendAdminEmail } from '@/lib/admin-alert';

export const dynamic = 'force-dynamic';

/** POST /api/admin/payments/test-email: sends one test alert to the admin inbox. */
export async function POST(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const status = adminEmailStatus();
  if (!status.configured) {
    return NextResponse.json({ error: 'Email pemberitahuan belum aktif. Pasang App Password Gmail di server dulu.' }, { status: 409 });
  }
  const ok = await sendAdminEmail({
    subject: 'Email uji dari AKURAT Exam',
    text: [
      'Email ini memastikan pemberitahuan pembayaran sudah tersambung.',
      'Setiap kali peserta memesan token atau melaporkan pembayaran, email seperti ini langsung masuk ke alamat ini.',
      '',
      'Kalau email ini masuk folder Spam, tandai sebagai Bukan spam.',
    ].join('\n'),
    link: { label: 'Buka halaman pembayaran', url: `${(process.env.NEXT_PUBLIC_APP_URL || 'https://e-akurat.com').replace(/\/$/, '')}/admin/payments` },
  });
  if (!ok) {
    return NextResponse.json({ error: 'Email gagal dikirim. Periksa App Password Gmail di server, lalu coba lagi.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, to: status.to });
}
