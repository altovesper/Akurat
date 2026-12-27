import { toMillis } from '@/lib/msat-session';
import { buildAdminMailto, effectiveStatus, type OrderStatus } from '@/lib/token-orders';

type Data = Record<string, unknown>;

/** Shape sent to the browser. Status already accounts for expiry. */
export function serializeOrder(id: string, d: Data, nowMs: number) {
  const expiresAtMs = toMillis(d.expiresAt);
  const status = effectiveStatus({ status: d.status as OrderStatus, expiresAtMs }, nowMs);
  const orderCode = String(d.orderCode ?? '');
  const quantity = Number(d.quantity ?? 0);
  const totalAmount = Number(d.totalAmount ?? 0);
  return {
    id,
    orderCode,
    packageId: String(d.packageId ?? ''),
    quantity,
    baseAmount: Number(d.baseAmount ?? 0),
    uniqueCode: Number(d.uniqueCode ?? 0),
    totalAmount,
    status,
    createdAtMs: toMillis(d.createdAt),
    expiresAtMs,
    reportedAtMs: toMillis(d.reportedAt),
    reviewedAtMs: toMillis(d.reviewedAt),
    hasProof: typeof d.proofFile === 'string' && d.proofFile.length > 0,
    proofUploadedAtMs: toMillis(d.proofUploadedAt),
    reviewNote: status === 'rejected' ? String(d.reviewNote ?? '') : '',
    contactUrl: buildAdminMailto({
      orderCode,
      userName: String(d.userName ?? ''),
      quantity,
      totalAmount,
    }),
  };
}
