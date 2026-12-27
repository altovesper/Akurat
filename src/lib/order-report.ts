import { notifyAdmins } from '@/lib/notify';
import { content } from '@/lib/notification-content';
import { sendAdminAlert } from '@/lib/admin-alert';
import { formatRupiah } from '@/lib/token-orders';

/** Tells the admins, in the app and by email or Telegram when configured, that a payment needs review. */
export async function announceReportedOrder(order: {
  orderCode: string;
  userName?: unknown;
  userEmail?: unknown;
  totalAmount: unknown;
  hasProof: boolean;
}): Promise<void> {
  const amount = formatRupiah(Number(order.totalAmount));
  await notifyAdmins(content.orderReported({
    orderCode: order.orderCode,
    participant: String(order.userName || order.userEmail || 'Peserta'),
    amount,
  }));
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://e-akurat.com').replace(/\/$/, '');
  await sendAdminAlert({
    subject: `Pembayaran menunggu validasi: ${order.orderCode}`,
    text: [
      `Kode order: ${order.orderCode}`,
      `Peserta: ${String(order.userName || 'Peserta')}`,
      `Nominal: ${amount}`,
      order.hasProof ? 'Bukti pembayaran sudah diunggah di aplikasi.' : 'Peserta belum mengunggah bukti di aplikasi; bukti mungkin dikirim lewat email.',
      '',
      'Cocokkan nominal dengan mutasi QRIS, lalu konfirmasi atau tolak di halaman admin.',
    ].join('\n'),
    link: { label: 'Buka halaman pembayaran', url: `${base}/admin/payments` },
  });
}
