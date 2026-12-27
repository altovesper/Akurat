'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, Check, ChevronRight, Clock, Coins, FileText, Hourglass, Loader2, QrCode, ShieldCheck, Sparkles, Ticket, XCircle,
} from 'lucide-react';
import { useLivePoll } from '@/hooks/useLivePoll';
import { EmptyState } from '@/components/ui/EmptyState';
import { useExamAuth } from '@/context/ExamAuthContext';
import { formatRupiah } from '@/lib/token-orders';
import { VALIDATION_SLA } from '@/lib/payment-config';

type OrderStatus = 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';

interface Order {
  id: string;
  orderCode: string;
  quantity: number;
  totalAmount: number;
  status: OrderStatus;
  createdAtMs: number | null;
  expiresAtMs: number | null;
  reportedAtMs: number | null;
  hasProof: boolean;
  reviewNote: string;
}

interface LedgerRow { id: string; delta: number; balanceAfter: number; type: string; reason: string; createdAtMs: number | null }
interface Pkg { id: string; quantity: number; price: number; label: string; badge?: string }

interface TokenData {
  tokenBalance: number;
  paywallEnabled: boolean;
  joinCost: number;
  qrisEnabled: boolean;
  packages: Pkg[];
  payee: { name: string; adminEmail: string };
  maxOpenOrders: number;
  orders: Order[];
  ledger: LedgerRow[];
}

const STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  pending: { label: 'Belum dibayar', cls: 'bg-[#FFF7E6] text-[#92400E]' },
  paid: { label: 'Lunas', cls: 'bg-[#ECFBF2] text-[#047857]' },
  rejected: { label: 'Ditolak', cls: 'bg-[#FFF1F2] text-[#BE123C]' },
  cancelled: { label: 'Dibatalkan', cls: 'bg-[#F1F5F9] text-[#64748B]' },
  expired: { label: 'Kedaluwarsa', cls: 'bg-[#F1F5F9] text-[#64748B]' },
};

const shortDate = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

function timeLeft(ms: number | null): string {
  if (!ms) return '';
  const left = ms - Date.now();
  if (left <= 0) return 'waktu habis';
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  return h > 0 ? `${h} jam ${m} menit lagi` : `${m} menit lagi`;
}

const ExamTokensPage: FC = () => {
  const router = useRouter();
  const { user, refreshProfile } = useExamAuth();
  const [data, setData] = useState<TokenData | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'orders' | 'ledger'>('orders');
  const lastBalance = useRef<number | null>(null);

  const fetchData = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/exam/tokens', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const d: TokenData = await res.json();
        setData(d);
        if (lastBalance.current !== null && lastBalance.current !== d.tokenBalance) void refreshProfile();
        lastBalance.current = d.tokenBalance;
      }
    } catch { /* keep the last data */ }
    setLoading(false);
  }, [user, refreshProfile]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useLivePoll(fetchData);

  const buy = async (pkg: Pkg) => {
    if (!user) return;
    setError('');
    setBuying(pkg.id);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/exam/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ packageId: pkg.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Gagal membuat order');
      router.push(`/exam/tokens/checkout/${body.order.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
      setBuying(null);
    }
  };

  if (loading || !data) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 size={22} className="animate-spin text-[#4F6EF7]" /></div>;
  }

  const open = data.orders.filter((o) => o.status === 'pending' || (o.status === 'expired' && (o.reportedAtMs || o.hasProof)));
  const atLimit = data.orders.filter((o) => o.status === 'pending').length >= data.maxOpenOrders;
  const cheapest = data.packages.reduce((min, p) => Math.min(min, p.price / p.quantity), Infinity);
  const examsLeft = Math.floor(data.tokenBalance / Math.max(1, data.joinCost));
  const low = data.paywallEnabled && data.tokenBalance < data.joinCost;
  const card = 'rounded-[24px] border border-[#ECE7DF] bg-white';

  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-8">
      <h1 className="font-display text-[28px] font-extrabold text-[#0F172A]">Token ujian</h1>
      <p className="mt-1 text-sm text-[#475569]">Satu token untuk satu kali ikut ujian. Beli lewat QRIS, token masuk setelah dicek admin.</p>

      {/* Balance */}
      <section className={`${card} mt-6 flex items-center gap-5 p-5`}>
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] bg-[#EDF1FE]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/topic-chemistry-flask.svg" alt="" className="h-10 w-auto" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[#64748B]">Saldo kamu</p>
          <p className="font-display text-4xl font-black leading-tight text-[#0F172A]">{data.tokenBalance} <span className="text-lg font-bold text-[#64748B]">token</span></p>
          <p className="text-[13px] text-[#475569]">
            {data.paywallEnabled ? `Cukup untuk ${examsLeft} kali ujian.` : 'Ujian sedang gratis, saldo belum terpakai.'}
          </p>
        </div>
      </section>
      {low && (
        <p className="mt-2 flex items-center gap-2 rounded-2xl bg-[#FFF7E6] px-4 py-3 text-[13px] font-semibold text-[#92400E]">
          <AlertCircle size={16} /> Saldo belum cukup untuk ikut ujian. Pilih paket di bawah.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl bg-[#FFF1F2] px-4 py-3 text-sm text-[#BE123C]">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {/* Unfinished orders */}
      {open.length > 0 && (
        <section className="mt-8" aria-labelledby="open-title">
          <h2 id="open-title" className="font-display text-lg font-extrabold text-[#0F172A]">Lanjutkan pembayaran</h2>
          <div className="mt-3 space-y-2.5">
            {open.map((o) => {
              const waiting = !!o.reportedAtMs || o.hasProof;
              return (
                <Link key={o.id} href={`/exam/tokens/checkout/${o.id}`} className={`${card} group flex items-center gap-4 p-4 hover:border-[#C7D2FE]`}>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${waiting ? 'bg-[#FFF7E6] text-[#D97706]' : 'bg-[#EDF1FE] text-[#4F6EF7]'}`}>
                    {waiting ? <Hourglass size={20} /> : <QrCode size={20} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-[#0F172A]">{o.quantity} token, {formatRupiah(o.totalAmount)}</span>
                    <span className="mt-0.5 block text-[13px] text-[#64748B]">
                      {waiting ? 'Sedang dicek admin' : `Belum dibayar, ${timeLeft(o.expiresAtMs)}`}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 rounded bg-[#F1F5F9] px-3.5 py-2 text-[13px] font-bold text-[#334155] group-hover:bg-[#EDF1FE] group-hover:text-[#4F6EF7]">
                    {waiting ? 'Lihat' : 'Bayar'} <ChevronRight size={15} />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Packages */}
      <section className="mt-10" aria-labelledby="pkg-title">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="pkg-title" className="font-display text-lg font-extrabold text-[#0F172A]">Beli token</h2>
          <span className="flex items-center gap-1.5 text-[13px] text-[#64748B]"><ShieldCheck size={15} className="text-[#00B84D]" /> Bayar dengan QRIS</span>
        </div>

        {!data.qrisEnabled ? (
          <div className={`${card} mt-3 px-5 py-4 text-sm text-[#475569]`}>
            Penjualan token sedang ditutup. Hubungi admin lewat email {data.payee.adminEmail} untuk menambah token.
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {data.packages.map((pkg) => {
                const featured = pkg.quantity === 5;
                const perToken = pkg.price / pkg.quantity;
                const isBuying = buying === pkg.id;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => buy(pkg)}
                    disabled={buying !== null || atLimit}
                    className={`relative flex flex-col rounded-[24px] border-2 bg-white p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F6EF7] disabled:cursor-not-allowed disabled:opacity-60 ${
                      featured ? 'border-[#4F6EF7]' : 'border-[#ECE7DF] hover:border-[#C7D2FE]'
                    }`}
                  >
                    {pkg.badge && (
                      <span className={`absolute -top-3 left-5 rounded px-3 py-1 text-[11px] font-bold ${featured ? 'bg-[#4F6EF7] text-white' : 'bg-[#FFEDD5] text-[#C2410C]'}`}>
                        {pkg.badge}
                      </span>
                    )}
                    <span className="font-display text-4xl font-black leading-none text-[#0F172A]">{pkg.quantity}</span>
                    <span className="mt-1 text-sm font-semibold text-[#475569]">token, untuk {pkg.quantity} kali ujian</span>
                    <span className="mt-5 text-xl font-extrabold text-[#0F172A]">{formatRupiah(pkg.price)}</span>
                    <span className={`mb-5 text-[13px] ${perToken > cheapest ? 'text-[#94A3B8]' : 'font-semibold text-[#00A344]'}`}>
                      {formatRupiah(Math.round(perToken))} per token
                    </span>
                    <span className={`mt-auto flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold ${featured ? 'bg-[#4F6EF7] text-white' : 'bg-[#EDF1FE] text-[#4F6EF7]'}`}>
                      {isBuying ? <><Loader2 size={15} className="animate-spin" /> Menyiapkan</> : `Beli ${pkg.quantity} token`}
                    </span>
                  </button>
                );
              })}
            </div>
            {atLimit && (
              <p className="mt-3 rounded-2xl bg-[#FFF7E6] px-4 py-3 text-[13px] text-[#92400E]">
                Kamu sudah punya {data.maxOpenOrders} order yang belum dibayar. Selesaikan atau batalkan salah satunya dulu.
              </p>
            )}
          </>
        )}

        {/* How it works: a real sequence, so it is numbered */}
        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { icon: Ticket, tint: 'bg-[#EFF4FF] text-[#4F6EF7]', title: 'Pilih paket', text: 'Total bayar dan kode unik dibuat otomatis.' },
            { icon: QrCode, tint: 'bg-[#FFF7E6] text-[#D97706]', title: 'Scan dan bayar', text: 'Dari e-wallet atau m-banking apa saja.' },
            { icon: Sparkles, tint: 'bg-[#ECFBF2] text-[#00A344]', title: 'Token masuk', text: `Setelah dicek admin, ${VALIDATION_SLA.summary.toLowerCase()}.` },
          ].map(({ icon: Icon, tint, title, text }, i) => (
            <li key={title} className="flex items-start gap-3 rounded-2xl bg-white/60 p-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon size={18} /></span>
              <span>
                <span className="block text-sm font-bold text-[#0F172A]">{i + 1}. {title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-[#64748B]">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-[#94A3B8]">
          Dengan membeli token kamu menyetujui <Link href="/terms#pembelian-token" className="font-semibold text-[#4F6EF7] hover:underline">ketentuan pembelian dan refund</Link>.
        </p>
      </section>

      {/* History */}
      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Riwayat</h2>
          <div role="tablist" aria-label="Jenis riwayat" className="inline-flex rounded-full bg-[#EFEBE4] p-1">
            {([['orders', 'Pembelian'], ['ledger', 'Pemakaian saldo']] as const).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${tab === id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B] hover:text-[#0F172A]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {tab === 'orders' ? (
            data.orders.length === 0 ? (
              <EmptyState compact tone="blue" icon={<Ticket size={28} />} title="Belum ada pembelian" description="Order token yang kamu buat akan muncul di sini." />
            ) : (
              <ul className={`${card} divide-y divide-[#F1EDE6] overflow-hidden`}>
                {data.orders.map((o) => {
                  const st = o.status === 'pending' && (o.reportedAtMs || o.hasProof) ? { label: 'Dicek admin', cls: 'bg-[#FFF7E6] text-[#92400E]' } : STATUS[o.status];
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-[#0F172A]">{o.quantity} token</p>
                        <p className="mt-1 text-[13px] text-[#64748B]">{shortDate(o.createdAtMs)}</p>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">Order {o.orderCode}</p>
                        {o.status === 'rejected' && o.reviewNote && (
                          <p className="mt-2 flex items-start gap-1.5 text-[13px] text-[#BE123C]"><XCircle size={14} className="mt-0.5 shrink-0" />{o.reviewNote}</p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="font-bold tabular-nums text-[#0F172A]">{formatRupiah(o.totalAmount)}</span>
                        <span className={`rounded px-2.5 py-1 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                      </div>
                      <span className="flex w-[104px] justify-end">
                      {o.status === 'paid' ? (
                        <Link href={`/exam/tokens/invoice/${o.id}`} className="flex items-center gap-1.5 rounded-full border border-[#E2E8F0] px-3.5 py-2 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"><FileText size={14} /> Invoice</Link>
                      ) : (o.status === 'pending' || o.status === 'expired' || o.status === 'rejected') ? (
                        <Link href={`/exam/tokens/checkout/${o.id}`} className="flex items-center gap-1 rounded-full border border-[#E2E8F0] px-3.5 py-2 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]">Detail <ChevronRight size={14} /></Link>
                      ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )
          ) : data.ledger.length === 0 ? (
            <EmptyState compact tone="blue" icon={<Coins size={28} />} title="Belum ada perubahan saldo" description="Token yang masuk dan terpakai akan tercatat di sini." />
          ) : (
            <ul className={`${card} divide-y divide-[#F1EDE6] overflow-hidden`}>
              {data.ledger.map((row) => (
                <li key={row.id} className="flex items-center gap-4 px-5 py-4">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${row.delta > 0 ? 'bg-[#ECFBF2] text-[#00A344]' : 'bg-[#F1F5F9] text-[#64748B]'}`}>
                    {row.delta > 0 ? <Check size={17} /> : <Clock size={17} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">{row.reason}</p>
                    <p className="mt-0.5 text-[13px] text-[#94A3B8]">{shortDate(row.createdAtMs)}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-extrabold tabular-nums ${row.delta > 0 ? 'text-[#00A344]' : 'text-[#0F172A]'}`}>{row.delta > 0 ? '+' : ''}{row.delta}</p>
                    <p className="text-xs text-[#94A3B8]">sisa {row.balanceAfter}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};

export default ExamTokensPage;
