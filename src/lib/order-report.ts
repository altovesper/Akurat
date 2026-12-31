import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { adminEmailStatus, sendAdminAlert, sendBuyerEmail } from '@/lib/admin-alert';
import { toMillis } from '@/lib/msat-session';
import { content } from '@/lib/notification-content';
import { notifyAdmins } from '@/lib/notify';
import { formatRupiah } from '@/lib/token-orders';

type Data = Record<string, unknown>;
/** What the admins hear about an order, and what the buyer hears. Each is mailed once. */
type BuyerMail = 'buyerCreated' | 'buyerPaid' | 'buyerRejected';
export type OrderMail = 'created' | 'reported' | BuyerMail;
const forBuyer = (kind: OrderMail): kind is BuyerMail => kind.startsWith('buyer');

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

export function buyerMail(id: string, kind: BuyerMail, order: Data) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://e-akurat.com').replace(/\/$/, '');
  const code = String(order.orderCode);
  const amount = formatRupiah(Number(order.totalAmount));
  const tokens = `${String(order.quantity)} token`;
  const closes = toMillis(order.expiresAt);
  const at = toMillis(order.reviewedAt);
  const facts = [`Kode pesanan: ${code}`, `Paket: ${tokens}`, `Total: ${amount}`];
  const hello = `Halo ${String(order.userName || 'Peserta')},`;
  if (kind === 'buyerPaid')
    return {
      subject: `${tokens} sudah masuk ke akunmu (${code})`,
      text: [hello, 'Pembayaranmu sudah diterima dan tokennya bisa langsung dipakai.', '', ...facts, ...(at ? [`Diterima: ${wib(at)}`] : [])].join('\n'),
      link: { label: 'Lihat bukti pembelian', url: `${base}/exam/tokens/invoice/${id}` },
    };
  if (kind === 'buyerRejected')
    return {
      subject: `Pembayaran pesanan ${code} belum bisa diterima`,
      text: [hello, 'Admin belum bisa mencocokkan pembayaran ini.', ...(order.reviewNote ? [`Alasan: ${String(order.reviewNote)}`] : []), '', ...facts].join('\n'),
      link: { label: 'Buka pesanan', url: `${base}/exam/tokens/checkout/${id}` },
    };
  return {
    subject: `Pesanan ${tokens}: bayar ${amount}`,
    text: [hello, 'Pesananmu sudah dibuat. Buka tombol di bawah, pindai kode QRIS, lalu kirim buktinya. Kalau sudah membayar, abaikan email ini.', '', ...facts, ...(closes ? [`Bayar sebelum: ${wib(closes)}`] : [])].join('\n'),
    link: { label: 'Bayar pesanan ini', url: `${base}/exam/tokens/checkout/${id}` },
  };
}

/** Some old profiles hold no email, so the sign-in account is asked as well. */
async function buyerEmail(order: Data): Promise<string> {
  const known = String(order.userEmail ?? '').trim();
  if (known.includes('@')) return known;
  const account = await adminAuth.getUser(String(order.userId ?? '')).catch(() => null);
  return account?.email ?? '';
}

const sending = new Set<string>();
/** Mails one order to the admins or its buyer, trying again when the mail server does not answer, and records that it went out. */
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
      const buyer = forBuyer(kind) ? await buyerEmail(order) : '';
      if (forBuyer(kind) && !buyer.includes('@')) return false;
      if (await (forBuyer(kind) ? sendBuyerEmail(buyerMail(id, kind, order), buyer) : sendAdminAlert(orderAlert(id, kind, order)))) {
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
  const waiting = await adminDb.collection('token_orders').where('status', 'in', ['pending', 'paid', 'rejected']).get();
  let sent = 0;
  for (const doc of waiting.docs) {
    const order = doc.data() as Data;
    const open = order.status === 'pending';
    if (now - (toMillis(open ? order.createdAt : order.reviewedAt) ?? 0) > MAIL_WITHIN_MS) continue;
    const kinds: OrderMail[] = !open ? [order.status === 'paid' ? 'buyerPaid' : 'buyerRejected'] : order.reportedAt ? ['reported'] : ['created', 'buyerCreated'];
    for (const kind of kinds) {
      if ((order.mailed as Data | undefined)?.[kind]) continue;
      if (await mailOrder(doc.id, kind, [0])) sent++;
    }
  }
  return sent;
}

/** Tells the admins, in the app and by email, that a payment needs review. */
export async function announceReportedOrder(id: string, order: Data): Promise<void> {
  await notifyAdmins(content.orderReported({ orderCode: String(order.orderCode), participant: String(order.userName || order.userEmail || 'Peserta'), amount: formatRupiah(Number(order.totalAmount)) }));
  void mailOrder(id, 'reported');
}
