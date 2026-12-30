/**
 * Static payment details. Prices live here (server side) so the browser can
 * never choose what it pays. Changing a price or the receiving account is a
 * code change on purpose.
 */

export interface TokenPackage {
  id: string;
  quantity: number;
  price: number;
  label: string;
  badge?: string;
}

export const TOKEN_PACKAGES: readonly TokenPackage[] = [
  { id: 'tk-1', quantity: 1, price: 25000, label: '1 Token' },
  { id: 'tk-5', quantity: 5, price: 100000, label: '5 Token', badge: 'Hemat 20%' },
  { id: 'tk-10', quantity: 10, price: 175000, label: '10 Token', badge: 'Hemat 30%' },
];

export const QRIS_INFO = {
  // Merchant details come from the deployment, not from the repository.
  merchantName: process.env.NEXT_PUBLIC_QRIS_MERCHANT_NAME ?? 'AKURAT',
  displayName: process.env.NEXT_PUBLIC_QRIS_DISPLAY_NAME ?? 'AKURAT',
  nmid: process.env.NEXT_PUBLIC_QRIS_NMID ?? '',
  imagePath: '/payment/qris.webp',
  /** Text inside the printed code; each order gets its own copy with the amount filled in. */
  payload: process.env.NEXT_PUBLIC_QRIS_PAYLOAD ?? '',
} as const;

/** Admin who validates payments. Contact goes by email, not WhatsApp. */
export const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? 'hello.akurat@gmail.com';

/** Gmail account that sends the automatic alerts to the admin. */
export const ALERT_SENDER_EMAIL = 'hello.akurat@gmail.com';

/** Shown to participants; adjust to what the admin can really promise. */
export const VALIDATION_SLA = {
  summary: 'Maksimal 1x24 jam',
  hours: 'Layanan validasi 08.00-21.00 WIB',
} as const;

/** Issuer printed on invoices. */
export const SELLER = {
  name: 'AKURAT Riset Group',
  product: 'AKURAT Exam',
  tagline: 'Adaptive Chemistry Learning',
} as const;

/** Payment proof screenshots kept privately on the server. */
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_DIR = 'payment_proofs';

/** An unpaid order stays open this long before it shows as expired. */
export const ORDER_TTL_MS = 24 * 60 * 60 * 1000;
/** A participant can hold this many unpaid orders at once. */
export const MAX_OPEN_ORDERS = 3;
/** Order creations allowed per participant in the rate-limit window. */
export const ORDER_RATE_LIMIT = { limit: 8, windowMs: 60 * 60 * 1000 };

export const PAYMENT_SETTINGS_COLLECTION = 'app_config';
export const PAYMENT_SETTINGS_DOC = 'payment_settings';
export const PAYMENT_AUDIT_ACTION = 'payment_qris_toggle';
