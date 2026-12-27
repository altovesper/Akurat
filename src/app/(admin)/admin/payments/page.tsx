'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Mail, Wallet, XCircle, Coins, Paperclip } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { AdminEmptyState, AdminErrorState, AdminPageHeader, AdminSection, AdminSkeleton } from '@/components/admin/AdminUI';
import { QRIS_PANEL, TokenPaywallPanel } from '@/components/admin/TokenPaywallPanel';
import { formatRupiah } from '@/lib/token-orders';

type Status = 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';

interface Order {
  id: string;
  orderCode: string;
  userName: string;
  userEmail: string;
  quantity: number;
  baseAmount: number;
  uniqueCode: number;
  totalAmount: number;
  status: Status;
  createdAtMs: number | null;
  expiresAtMs: number | null;
  reportedAtMs: number | null;
  hasProof?: boolean;
  reviewedAtMs: number | null;
  reviewedByName: string;
  reviewNote: string;
}

interface PaymentsResponse {
  orders: Order[];
  summary: { awaitingReview: number; unpaid: number; paidAmount30d: number; paidTokens30d: number };
  payee: { name: string; nmid: string; email: string };
  alertEmail?: { configured: boolean; to: string; from: string };
}

type Filter = 'review' | 'unpaid' | 'done' | 'all';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'review', label: 'Perlu divalidasi' },
  { id: 'unpaid', label: 'Belum dibayar' },
  { id: 'done', label: 'Selesai' },
  { id: 'all', label: 'Semua' },
];

const STATUS_STYLE: Record<Status, { label: string; className: string }> = {
  pending: { label: 'Menunggu', className: 'bg-amber-50 text-amber-700' },
  paid: { label: 'Lunas', className: 'bg-emerald-50 text-emerald-700' },
  rejected: { label: 'Ditolak', className: 'bg-rose-50 text-rose-700' },
  cancelled: { label: 'Dibatalkan', className: 'bg-slate-100 text-slate-600' },
  expired: { label: 'Kedaluwarsa', className: 'bg-slate-100 text-slate-600' },
};

const formatTime = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';

function matchesFilter(o: Order, filter: Filter): boolean {
  switch (filter) {
    case 'review': return (o.status === 'pending' && !!o.reportedAtMs) || (o.status === 'expired' && !!o.reportedAtMs);
    case 'unpaid': return o.status === 'pending' && !o.reportedAtMs;
    case 'done': return o.status === 'paid' || o.status === 'rejected' || o.status === 'cancelled';
    default: return true;
  }
}

export default function PaymentsPage() {
  const { user } = useAuth();
  const { data, error, isLoading, mutate } = useAuthSWR<PaymentsResponse>('/api/admin/payments');
  const [filter, setFilter] = useState<Filter>('review');
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<{ order: Order; action: 'confirm' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [openingProof, setOpeningProof] = useState<string | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);

  const sendTestEmail = async () => {
    if (!user) return;
    setTestingEmail(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/payments/test-email', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Email uji gagal dikirim');
      setFeedback({ ok: true, text: `Email uji terkirim ke ${body.to}. Cek kotak masuk dan folder Spam.` });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Email uji gagal dikirim' });
    }
    setTestingEmail(false);
  };

  // The proof needs the admin's token, so it is fetched and shown from a blob
  // URL. The tab opens first so the browser does not block it as a popup.
  const viewProof = async (order: Order) => {
    if (!user) return;
    const tab = window.open('', '_blank');
    setOpeningProof(order.id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/exam/tokens/orders/${order.id}/proof`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Bukti tidak dapat dimuat');
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Bukti tidak dapat dimuat' });
    }
    setOpeningProof(null);
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.orders ?? [])
      .filter((o) => matchesFilter(o, filter))
      .filter((o) => !q || `${o.orderCode} ${o.userName} ${o.userEmail} ${o.totalAmount}`.toLowerCase().includes(q));
  }, [data, filter, search]);

  const close = () => { setTarget(null); setNote(''); setDialogError(''); };

  const submit = async () => {
    if (!user || !target) return;
    setSaving(true);
    setDialogError('');
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/payments/${target.order.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: target.action, note }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Gagal memproses order');
      setFeedback({
        ok: true,
        text: target.action === 'confirm'
          ? `${target.order.quantity} token ditambahkan ke ${target.order.userName || 'peserta'}.`
          : `Order ${target.order.orderCode} ditolak.`,
      });
      close();
      await mutate();
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Gagal memproses order');
    }
    setSaving(false);
  };

  if (isLoading) return <div className="mx-auto max-w-[1200px] overflow-hidden rounded-xl border border-slate-200 bg-white"><AdminSkeleton rows={6} /></div>;
  if (error || !data) return <AdminErrorState onRetry={() => { void mutate(); }} />;

  const { summary, payee } = data;
  const cards = [
    { icon: Clock, color: 'text-amber-600', value: String(summary.awaitingReview), label: 'Menunggu validasi (sudah dilaporkan peserta)' },
    { icon: Wallet, color: 'text-slate-500', value: String(summary.unpaid), label: 'Order belum dibayar' },
    { icon: Coins, color: 'text-emerald-700', value: formatRupiah(summary.paidAmount30d), label: `30 hari: ${summary.paidTokens30d} token terjual` },
  ];

  const confirming = target?.action === 'confirm';

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-10">
      <AdminPageHeader
        icon={<Wallet size={22} />}
        eyebrow="AKURAT Exam"
        title="Pembayaran"
        description={`Peserta membayar lewat QRIS atas nama ${payee.name}, lalu mengunggah bukti di aplikasi atau mengirimnya ke ${payee.email}. Cocokkan nominal dan kode order dengan mutasi, lalu konfirmasi di sini.`}
      />

      {data?.alertEmail && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
          <p className="flex min-w-0 items-start gap-2.5 text-sm text-slate-600">
            <Mail size={17} className={`mt-0.5 shrink-0 ${data.alertEmail.configured ? 'text-slate-400' : 'text-amber-600'}`} aria-hidden="true" />
            {data.alertEmail.configured
              ? <span>Setiap laporan pembayaran juga dikirim ke <strong className="font-semibold text-slate-800">{data.alertEmail.to}</strong> dari {data.alertEmail.from}.</span>
              : <span><strong className="font-semibold text-amber-700">Email pemberitahuan belum aktif.</strong> App Password Gmail untuk {data.alertEmail.from} belum dipasang di server, jadi laporan baru hanya muncul di sini.</span>}
          </p>
          {data.alertEmail.configured && (
            <button type="button" onClick={sendTestEmail} disabled={testingEmail} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              {testingEmail ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} Kirim email uji
            </button>
          )}
        </div>
      )}

      <TokenPaywallPanel panel={QRIS_PANEL} />

      <section className="grid gap-3 sm:grid-cols-3">
        {cards.map(({ icon: Icon, color, value, label }) => (
          <article key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Icon size={18} className={color} aria-hidden="true" />
            <p className="mt-4 text-3xl font-extrabold text-slate-900">{value}</p>
            <p className="mt-1 text-xs font-semibold text-slate-500">{label}</p>
          </article>
        ))}
      </section>

      {feedback && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 ring-1 ring-emerald-100">{feedback.text}</p>
      )}

      <AdminSection
        title="Daftar order"
        description="Nominal transfer = harga paket + kode unik, supaya setiap order bisa dikenali di mutasi."
        actions={
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama, atau nominal"
            aria-label="Cari order"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 sm:w-64"
          />
        }
      >
        <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${filter === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <AdminEmptyState title="Tidak ada order" description="Order peserta yang sesuai dengan filter ini akan muncul di sini." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left">
              <thead className="border-y border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Peserta</th>
                  <th className="px-5 py-3.5 text-right">Paket</th>
                  <th className="px-5 py-3.5 text-right">Transfer</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((o) => {
                  const st = STATUS_STYLE[o.status];
                  const actionable = o.status === 'pending' || o.status === 'expired';
                  return (
                    <tr key={o.id} className="align-top hover:bg-slate-50/60">
                      <td className="px-6 py-5">
                        <p className="text-sm font-bold tracking-wide text-slate-800">{o.orderCode}</p>
                        <p className="mt-1.5 text-xs text-slate-500">{formatTime(o.createdAtMs)}</p>
                      </td>
                      <td className="px-5 py-5">
                        <p className="text-sm font-semibold text-slate-800">{o.userName || '-'}</p>
                        <p className="mt-1.5 break-all text-xs text-slate-500">{o.userEmail}</p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-5 text-right text-sm tabular-nums text-slate-700">{o.quantity} token</td>
                      <td className="whitespace-nowrap px-5 py-5 text-right">
                        <p className="text-sm font-bold tabular-nums text-slate-900">{formatRupiah(o.totalAmount)}</p>
                        <p className="mt-1.5 text-xs text-slate-500">Kode unik {o.uniqueCode}</p>
                      </td>
                      <td className="px-5 py-5">
                        <div className="flex flex-col items-start gap-2">
                          <span className={`rounded-md px-2.5 py-1 text-xs font-semibold ${st.className}`}>{st.label}</span>
                          {o.reportedAtMs && actionable && <p className="text-xs font-medium text-amber-700">Dilaporkan {formatTime(o.reportedAtMs)}</p>}
                          {!o.reportedAtMs && o.status === 'pending' && <p className="text-xs text-slate-400">Belum ada laporan bayar</p>}
                          {o.hasProof && (
                            <button type="button" onClick={() => viewProof(o)} disabled={openingProof === o.id} className="inline-flex items-center gap-1.5 rounded-md border border-indigo-100 bg-indigo-50/60 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60">
                              {openingProof === o.id ? <Loader2 size={12} className="animate-spin" /> : <Paperclip size={12} />} Lihat bukti
                            </button>
                          )}
                          {o.status === 'paid' && <p className="text-xs text-slate-500">Oleh {o.reviewedByName || 'admin'}, {formatTime(o.reviewedAtMs)}</p>}
                          {o.status === 'rejected' && o.reviewNote && <p className="max-w-[240px] text-xs leading-relaxed text-slate-500">{o.reviewNote}</p>}
                        </div>
                      </td>
                      <td className="px-6 py-5 text-right">
                        {actionable ? (
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => { setFeedback(null); setTarget({ order: o, action: 'confirm' }); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Konfirmasi</button>
                            <button type="button" onClick={() => { setFeedback(null); setTarget({ order: o, action: 'reject' }); }} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Tolak</button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Selesai</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      {target && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/40 p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) close(); }}
          onKeyDown={(e) => { if (e.key === 'Escape' && !saving) close(); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="order-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${confirming ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                {confirming ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              </div>
              <div>
                <h2 id="order-title" className="text-base font-bold text-slate-900">{confirming ? 'Konfirmasi pembayaran?' : 'Tolak pembayaran?'}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {confirming
                    ? `Pastikan dana ${formatRupiah(target.order.totalAmount)} sudah masuk. ${target.order.quantity} token langsung ditambahkan ke ${target.order.userName || 'peserta'} dan tidak bisa dikonfirmasi dua kali.`
                    : 'Peserta akan menerima notifikasi beserta alasan penolakan. Tidak ada token yang ditambahkan.'}
                </p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
              <dt className="text-slate-500">Order</dt><dd className="text-right font-mono font-bold text-slate-800">{target.order.orderCode}</dd>
              <dt className="text-slate-500">Nominal transfer</dt><dd className="text-right font-bold text-slate-800">{formatRupiah(target.order.totalAmount)}</dd>
              <dt className="text-slate-500">Paket</dt><dd className="text-right font-bold text-slate-800">{target.order.quantity} token</dd>
              {target.order.status === 'expired' && <><dt className="text-amber-700">Status</dt><dd className="text-right font-bold text-amber-700">Order sudah kedaluwarsa</dd></>}
            </dl>
            <label htmlFor="order-note" className="mb-1.5 mt-4 block text-xs font-semibold text-slate-600">
              {confirming ? 'Catatan (opsional, mis. referensi mutasi)' : 'Alasan penolakan (dilihat peserta)'}
            </label>
            <textarea
              id="order-note"
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={200}
              placeholder={confirming ? 'Contoh: Masuk 20 Des 13.40 di GoPay Merchant' : 'Contoh: Dana belum masuk atau nominal tidak sesuai'}
              className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
            {dialogError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{dialogError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={close} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">Batal</button>
              <button
                type="button"
                onClick={submit}
                disabled={saving || (!confirming && note.trim().length < 5)}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${confirming ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                {confirming ? 'Ya, konfirmasi' : 'Ya, tolak'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
