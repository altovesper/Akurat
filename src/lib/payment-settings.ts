import { adminDb } from '@/lib/firebase-admin';
import { PAYMENT_SETTINGS_COLLECTION, PAYMENT_SETTINGS_DOC } from '@/lib/payment-config';

export interface PaymentSettings {
  qrisEnabled: boolean;
  updatedAtMs: number | null;
  updatedById: string | null;
  updatedByName: string | null;
}

export type SwitchCheck =
  | { ok: true; enabled: boolean; reason: string }
  | { ok: false; error: string };

/** Same rules as the paywall switch: boolean, an actual change, and a recorded reason. */
export function validateSwitch(enabled: unknown, reason: unknown, current: boolean): SwitchCheck {
  if (typeof enabled !== 'boolean') return { ok: false, error: 'Status harus berupa nyala atau mati' };
  if (enabled === current) {
    return { ok: false, error: enabled ? 'Pembayaran QRIS sudah menyala' : 'Pembayaran QRIS sudah mati' };
  }
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (text.length < 5 || text.length > 200) return { ok: false, error: 'Alasan wajib diisi (5-200 karakter)' };
  return { ok: true, enabled, reason: text };
}

function toMs(value: unknown): number | null {
  const v = value as { toDate?: () => Date; _seconds?: number; seconds?: number } | Date | null | undefined;
  if (!v) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  const sec = v._seconds ?? v.seconds;
  return typeof sec === 'number' ? sec * 1000 : null;
}

/** QRIS sales are on until an admin switches them off. */
export async function getPaymentSettings(): Promise<PaymentSettings> {
  const snap = await adminDb.collection(PAYMENT_SETTINGS_COLLECTION).doc(PAYMENT_SETTINGS_DOC).get();
  const data = snap.exists() ? snap.data() ?? {} : {};
  return {
    qrisEnabled: data.qrisEnabled !== false,
    updatedAtMs: toMs(data.updatedAt),
    updatedById: (data.updatedById as string) ?? null,
    updatedByName: (data.updatedByName as string) ?? null,
  };
}
