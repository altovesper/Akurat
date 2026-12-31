import {
  ADMIN_EMAIL,
  ORDER_TTL_MS,
  QRIS_INFO,
  TOKEN_PACKAGES,
  type TokenPackage,
} from '@/lib/payment-config';
import { MAX_TOKENS, tokenTotal } from '@/lib/token-tariff';

export type OrderStatus = 'pending' | 'paid' | 'rejected' | 'cancelled';
export type EffectiveOrderStatus = OrderStatus | 'expired';

export interface OrderLike {
  status: OrderStatus;
  expiresAtMs: number | null;
}

export const UNIQUE_CODE_MIN = 1;
export const UNIQUE_CODE_MAX = 99;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function findPackage(id: unknown): TokenPackage | null {
  if (typeof id !== 'string') return null;
  return TOKEN_PACKAGES.find((p) => p.id === id) ?? null;
}

/** What is being bought: a package on sale, or any whole number of tokens at the published tariff. */
export function findPurchase(body: { packageId?: unknown; quantity?: unknown }): TokenPackage | null {
  if (body.packageId !== undefined) return findPackage(body.packageId);
  const n = body.quantity;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_TOKENS) return null;
  return TOKEN_PACKAGES.find((p) => p.quantity === n) ?? { id: 'custom', quantity: n, price: tokenTotal(n), label: `${n} Token` };
}

/** Human readable code the participant quotes to the admin, e.g. AKR-261220-K7QD. */
export function generateOrderCode(now: Date, randomByte: () => number): string {
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += CODE_ALPHABET[randomByte() % CODE_ALPHABET.length];
  return `AKR-${yy}${mm}${dd}-${suffix}`;
}

/** Adds a small unique amount so the admin can tell transfers apart in the payment history. */
export function randomUniqueCode(randomInt: (max: number) => number): number {
  return UNIQUE_CODE_MIN + randomInt(UNIQUE_CODE_MAX - UNIQUE_CODE_MIN + 1);
}

export function totalWithCode(price: number, uniqueCode: number): number {
  return price + uniqueCode;
}

export function effectiveStatus(order: OrderLike, nowMs: number): EffectiveOrderStatus {
  if (order.status === 'pending' && order.expiresAtMs !== null && order.expiresAtMs <= nowMs) return 'expired';
  return order.status;
}

export function isOpen(order: OrderLike, nowMs: number): boolean {
  return effectiveStatus(order, nowMs) === 'pending';
}

export function expiryFrom(nowMs: number): number {
  return nowMs + ORDER_TTL_MS;
}

export type ReviewAction = 'confirm' | 'reject';

export type ReviewCheck =
  | { ok: true; action: ReviewAction; note: string }
  | { ok: false; error: string };

/**
 * Admin decision on an order. Confirming needs no reason (the payment itself
 * is the reason) but an optional reference; rejecting needs a reason the
 * participant will see.
 */
export function validateReview(action: unknown, note: unknown, status: EffectiveOrderStatus): ReviewCheck {
  if (action !== 'confirm' && action !== 'reject') return { ok: false, error: 'Tindakan tidak dikenal' };
  if (status === 'paid') return { ok: false, error: 'Order ini sudah dikonfirmasi' };
  if (status === 'rejected') return { ok: false, error: 'Order ini sudah ditolak' };
  if (status === 'cancelled') return { ok: false, error: 'Order ini sudah dibatalkan peserta' };
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > 200) return { ok: false, error: 'Catatan maksimal 200 karakter' };
  if (action === 'reject' && text.length < 5) return { ok: false, error: 'Alasan penolakan wajib diisi (5-200 karakter)' };
  return { ok: true, action, note: text };
}

/** INV-261220-K7QD for order AKR-261220-K7QD. */
export function invoiceNumber(orderCode: string): string {
  return `INV-${orderCode.replace(/^AKR-/, '')}`;
}

const ONES = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

function say(n: number): string {
  const rest = (r: number) => (r > 0 ? ` ${say(r)}` : '');
  if (n < 12) return ONES[n];
  if (n < 20) return `${say(n - 10)} belas`;
  if (n < 100) return `${say(Math.floor(n / 10))} puluh${rest(n % 10)}`;
  if (n < 200) return `seratus${rest(n - 100)}`;
  if (n < 1000) return `${say(Math.floor(n / 100))} ratus${rest(n % 100)}`;
  if (n < 2000) return `seribu${rest(n - 1000)}`;
  if (n < 1_000_000) return `${say(Math.floor(n / 1000))} ribu${rest(n % 1000)}`;
  if (n < 1_000_000_000) return `${say(Math.floor(n / 1_000_000))} juta${rest(n % 1_000_000)}`;
  return `${say(Math.floor(n / 1_000_000_000))} miliar${rest(n % 1_000_000_000)}`;
}

/** Amount in words for the invoice, e.g. "Seratus ribu tiga puluh tujuh rupiah". */
export function terbilang(amount: number): string {
  const n = Math.max(0, Math.floor(amount));
  const words = n === 0 ? 'nol' : say(n);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} rupiah`;
}

export function formatRupiah(n: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);
}

/** mailto link to the admin with the order details prefilled. */
export function buildAdminMailto(order: {
  orderCode: string;
  userName: string;
  quantity: number;
  totalAmount: number;
}): string {
  const subject = `Validasi pembayaran ${order.orderCode}`;
  const body = [
    'Halo Admin, saya sudah membayar token AKURAT Exam lewat QRIS.',
    '',
    `Kode order: ${order.orderCode}`,
    `Nama: ${order.userName}`,
    `Paket: ${order.quantity} token`,
    `Total dibayar: ${formatRupiah(order.totalAmount)}`,
    `Penerima: ${QRIS_INFO.displayName}`,
    '',
    'Mohon divalidasi. Tangkapan layar bukti pembayaran saya lampirkan di email ini.',
  ].join('\n');
  return `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
