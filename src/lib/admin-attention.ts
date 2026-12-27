import { effectiveStatus, type OrderStatus } from '@/lib/token-orders';
import { toMillis } from '@/lib/msat-session';

type Data = Record<string, unknown>;

export type AttentionTone = 'urgent' | 'live' | 'info';

export interface AttentionItem {
  key: string;
  count: number;
  tone: AttentionTone;
  title: string;
  detail: string;
  href: string;
}

export interface AttentionSummary {
  items: AttentionItem[];
  /** Badge per sidebar link, keyed by its href. */
  badges: Record<string, { count: number; tone: AttentionTone }>;
  /** Items that need an admin to act (not just watch). */
  actionCount: number;
}

const LIVE_MSAT = new Set(['waiting', 'in_progress', 'on_break']);
/** Three stages with breaks fit well inside this; older sessions were left open. */
const MSAT_LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;

/** Same cut-off the exam start route uses to expire a school session. */
function schoolSessionLive(s: Data, nowMs: number): boolean {
  if (s.status !== 'in_progress') return false;
  const started = toMillis(s.startedAt);
  if (!started) return false;
  const durationMin = typeof s.durationMinutes === 'number' && s.durationMinutes > 0 ? s.durationMinutes : 50;
  return nowMs - started <= (durationMin + 5) * 60 * 1000;
}

function msatSessionLive(s: Data, nowMs: number): boolean {
  if (!LIVE_MSAT.has(String(s.status))) return false;
  const since = toMillis(s.startedAt) ?? toMillis(s.createdAt);
  return !!since && nowMs - since <= MSAT_LIVE_WINDOW_MS;
}

/**
 * Turns raw documents into what the admin should look at now. Kept free of
 * database calls so the rules can be tested directly.
 */
export function summarizeAttention(input: {
  orders: Data[];
  msatSessions: Data[];
  msatExams: Data[];
  schoolSessions: Data[];
  pendingVerifications: number;
  nowMs: number;
}): AttentionSummary {
  let toReview = 0;
  let unpaid = 0;
  for (const order of input.orders) {
    const status = effectiveStatus({ status: order.status as OrderStatus, expiresAtMs: toMillis(order.expiresAt) }, input.nowMs);
    const reported = Boolean(order.reportedAt);
    if ((status === 'pending' || status === 'expired') && reported) toReview++;
    else if (status === 'pending') unpaid++;
  }

  let msatLive = 0;
  let anomalies = 0;
  for (const s of input.msatSessions) {
    if (msatSessionLive(s, input.nowMs)) msatLive++;
    const flagged = Array.isArray(s.anomalyFlags) && s.anomalyFlags.length > 0;
    if (flagged && s.status !== 'cancelled' && !s.anomalyReview) anomalies++;
  }
  const activeExams = input.msatExams.filter((e) => e.status === 'active').length;
  const schoolLive = input.schoolSessions.filter((s) => schoolSessionLive(s, input.nowMs)).length;

  const candidates: AttentionItem[] = [
    {
      key: 'payments', count: toReview, tone: 'urgent', href: '/admin/payments',
      title: `${toReview} pembayaran menunggu validasi`,
      detail: 'Peserta sudah melapor bayar. Cocokkan dengan mutasi QRIS lalu konfirmasi.',
    },
    {
      key: 'anomalies', count: anomalies, tone: 'urgent', href: '/admin/msat/anomalies',
      title: `${anomalies} anomali ujian belum ditinjau`,
      detail: 'Sesi yang ditandai sistem menunggu keputusan admin.',
    },
    {
      key: 'verifications', count: input.pendingVerifications, tone: 'urgent', href: '/admin/exam-users',
      title: `${input.pendingVerifications} peserta menunggu verifikasi`,
      detail: 'Periksa identitas peserta AKURAT Exam.',
    },
    {
      key: 'msat-live', count: msatLive, tone: 'live', href: '/admin/msat',
      title: `${msatLive} peserta sedang ujian MSAT`,
      detail: activeExams > 0 ? `${activeExams} ujian MSAT aktif. Pantau di Exam Live Monitor.` : 'Pantau di Exam Live Monitor.',
    },
    {
      key: 'school-live', count: schoolLive, tone: 'live', href: '/admin/ujian',
      title: `${schoolLive} siswa sedang ujian sekolah`,
      detail: 'Sesi ujian sekolah yang sedang berjalan.',
    },
    {
      key: 'unpaid', count: unpaid, tone: 'info', href: '/admin/payments',
      title: `${unpaid} order belum dibayar`,
      detail: 'Order QRIS yang masih menunggu pembayaran peserta.',
    },
  ];

  const items = candidates.filter((item) => item.count > 0);
  const badges: AttentionSummary['badges'] = {};
  for (const item of items) {
    if (item.key === 'unpaid') continue;
    // One sidebar link can collect several items; the most pressing tone wins.
    const current = badges[item.href];
    badges[item.href] = current
      ? { count: current.count + item.count, tone: current.tone === 'urgent' ? 'urgent' : item.tone }
      : { count: item.count, tone: item.tone };
  }

  return {
    items,
    badges,
    actionCount: items.filter((i) => i.tone === 'urgent').reduce((n, i) => n + i.count, 0),
  };
}
