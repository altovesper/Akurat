import { adminDb } from '@/lib/firebase-admin';
import { adminEmailStatus, sendAdminAlert } from '@/lib/admin-alert';
import { toMillis } from '@/lib/msat-session';
import { content } from '@/lib/notification-content';
import { notifyAdmins } from '@/lib/notify';
import { formatRupiah } from '@/lib/token-orders';

type Data = Record<string, unknown>;
/** Someone opened an order, or says it is paid. Each is mailed once. */
export type OrderMail = 'created' | 'reported';

const RETRY_MS = [0, 4_000, 20_000];
/** Orders older than this are no longer worth an email. */
const MAIL_WITHIN_MS = 48 * 60 * 60_000;

const wib = (ms: number) => `${new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} WIB`;

export function orderAlert(id: string, kind: OrderMail, order: Data) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://e-akurat.com').replace(/\/$/, '');
  const amount = formatRupiah(Number(order.totalAmount));
  const who = String(order.userName || 'Peserta');
  const at = toMillis(kind === 'created' ? order.createdAt : order.reportedAt);
  const closes = toMillis(order.expiresAt);
  return {
    subject: kind === 'created' ? `Pesanan token baru: ${amount} dari ${who}` : `Pembayaran menunggu validasi: ${String(order.orderCode)}`,
    text: [
      `Kode order: ${String(order.orderCode)}`,
      `Peserta: ${who}`,
      ...(order.quantity ? [`Paket: ${String(order.quantity)} token`] : []),
      `Nominal: ${amount}`,
      ...(at ? [`${kind === 'created' ? 'Dipesan' : 'Dilaporkan'}: ${wib(at)}`] : []),
      ...(kind === 'created' && closes ? [`Berlaku sampai: ${wib(closes)}`] : []),
      '',
      ...(kind === 'created'
        ? ['Peserta baru membuka pesanan dan belum melapor sudah membayar.', 'Kalau nominal ini sudah masuk ke mutasi QRIS, pesanannya bisa langsung dikonfirmasi.']
        : [order.proofFile ? 'Bukti pembayaran sudah diunggah di aplikasi.' : 'Peserta belum mengunggah bukti di aplikasi; bukti mungkin dikirim lewat email.', 'Cocokkan nominal dengan mutasi QRIS, lalu konfirmasi atau tolak di halaman admin.']),
    ].join('\n'),
    link: { label: 'Buka pesanan ini', url: `${base}/admin/payments?order=${id}` },
  };
}

const sending = new Set<string>();
/** Mails one order to the admins, trying again when the mail server does not answer, and records that it went out. */
export async function mailOrder(id: string, kind: OrderMail, waits: readonly number[] = RETRY_MS): Promise<boolean> {
  const key = `${id}:${kind}`;
  if (sending.has(key)) return false;
  sending.add(key);
  try {
    const ref = adminDb.collection('token_orders').doc(id);
    for (const wait of waits) {
      if (wait) await new Promise((done) => setTimeout(done, wait));
      const order = (await ref.get()).data() as Data | undefined;
      if (!order || (order.mailed as Data | undefined)?.[kind]) return true;
      if (await sendAdminAlert(orderAlert(id, kind, order))) {
        const now = (await ref.get()).data() as Data | undefined;
        await ref.update({ mailed: { ...((now?.mailed as Data | undefined) ?? {}), [kind]: Date.now() } });
        return true;
      }
      if (!adminEmailStatus().configured) return false;
    }
    return false;
  } catch (err) {
    console.error('[order-mail] failed:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    sending.delete(key);
  }
}

/** Orders whose email never went out, for example because the server restarted at that moment. */
export async function mailMissedOrders(now = Date.now()): Promise<number> {
  if (!adminEmailStatus().configured) return 0;
  const waiting = await adminDb.collection('token_orders').where('status', '==', 'pending').get();
  let sent = 0;
  for (const doc of waiting.docs) {
    const order = doc.data() as Data;
    if (now - (toMillis(order.createdAt) ?? 0) > MAIL_WITHIN_MS) continue;
    const kind: OrderMail = order.reportedAt ? 'reported' : 'created';
    if ((order.mailed as Data | undefined)?.[kind]) continue;
    if (await mailOrder(doc.id, kind, [0])) sent++;
  }
  return sent;
}

/** Tells the admins, in the app and by email, that a payment needs review. */
export async function announceReportedOrder(id: string, order: Data): Promise<void> {
  await notifyAdmins(content.orderReported({ orderCode: String(order.orderCode), participant: String(order.userName || order.userEmail || 'Peserta'), amount: formatRupiah(Number(order.totalAmount)) }));
  void mailOrder(id, 'reported');
}
