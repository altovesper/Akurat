'use client';

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle, ArrowLeft, Check, CheckCircle2, ChevronDown, Clock, Copy, FileText, Home, ImagePlus,
  Loader2, Mail, Maximize2, RotateCcw, ShieldCheck, Upload, XCircle,
} from 'lucide-react';
import { useExamAuth } from '@/context/ExamAuthContext';
import { useLivePoll } from '@/hooks/useLivePoll';
import { formatRupiah } from '@/lib/token-orders';
import { PROOF_MAX_BYTES, VALIDATION_SLA } from '@/lib/payment-config';
import { QrisLightbox } from '@/components/exam/QrisLightbox';
import { ConfirmDialog } from '@/components/exam/ConfirmDialog';

type OrderStatus = 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';

interface Order {
  id: string;
  orderCode: string;
  quantity: number;
  baseAmount: number;
  uniqueCode: number;
  totalAmount: number;
  status: OrderStatus;
  createdAtMs: number | null;
  expiresAtMs: number | null;
  reportedAtMs: number | null;
  reviewedAtMs: number | null;
  hasProof: boolean;
  proofUploadedAtMs: number | null;
  reviewNote: string;
  contactUrl: string;
}

interface Payee { name: string; merchantName: string; nmid: string; qrisImage: string; adminEmail: string }

const STEPS = ['Pesanan', 'Bayar', 'Kirim bukti', 'Divalidasi'];

const dateTime = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';

function useCountdown(targetMs: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!targetMs) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [targetMs]);
  if (!targetMs) return null;
  const left = Math.max(0, targetMs - now);
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return { left, text: [h, m, s].map((n) => String(n).padStart(2, '0')).join(':') };
}

const Stepper: FC<{ current: number; done: boolean }> = ({ current, done }) => (
  <ol className="flex items-start" aria-label="Tahap pembayaran">
    {STEPS.map((label, i) => {
      const complete = done || i < current;
      const active = !done && i === current;
      return (
        <li key={label} className="relative flex flex-1 flex-col items-center text-center" aria-current={active ? 'step' : undefined}>
          {i > 0 && (
            <span className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${complete || active ? 'bg-[#4F6EF7]' : 'bg-[#E2E8F0]'}`} aria-hidden="true" />
          )}
          <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
            complete ? 'bg-[#4F6EF7] text-white' : active ? 'bg-[#EDF1FE] text-[#4F6EF7] ring-2 ring-[#4F6EF7]' : 'bg-[#F1F5F9] text-[#94A3B8]'
          }`}>
            {complete ? <Check size={15} strokeWidth={3} /> : i + 1}
          </span>
          <span className={`mt-2 text-xs font-semibold leading-tight ${active ? 'text-[#4F6EF7]' : complete ? 'text-[#0F172A]' : 'text-[#94A3B8]'}`}>{label}</span>
        </li>
      );
    })}
  </ol>
);

/** Amount with the unique code picked out, since those digits must match exactly. */
const Amount: FC<{ total: number; unique: number }> = ({ total, unique }) => {
  const text = formatRupiah(total);
  const tail = String(unique).padStart(3, '0').slice(-3);
  const cut = text.endsWith(tail) ? text.length - tail.length : text.length;
  return (
    <span className="font-display text-[34px] font-black leading-none text-[#0F172A] tabular-nums">
      {text.slice(0, cut)}<span className="rounded-md bg-[#FFEDD5] px-1 text-[#EA580C]">{text.slice(cut)}</span>
    </span>
  );
};

const CheckoutPage: FC = () => {
  const params = useParams();
  const router = useRouter();
  const orderId = params.id as string;
  const { user, refreshProfile } = useExamAuth();

  const [order, setOrder] = useState<Order | null>(null);
  const [payee, setPayee] = useState<Payee | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [wantsUpload, setWantsUpload] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [copied, setCopied] = useState<'amount' | 'code' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'upload' | 'cancel' | null>(null);
  const [error, setError] = useState('');
  const [howOpen, setHowOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastStatus = useRef<OrderStatus | null>(null);

  const load = useCallback(async () => {
    if (!user || !orderId) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/exam/tokens/orders/${orderId}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Order tidak dapat dimuat');
      setOrder(body.order);
      setPayee(body.payee);
      // Refresh the balance in the header the moment the admin confirms.
      if (lastStatus.current && lastStatus.current !== 'paid' && body.order.status === 'paid') void refreshProfile();
      lastStatus.current = body.order.status;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Order tidak dapat dimuat');
    }
    setLoading(false);
  }, [user, orderId, refreshProfile]);

  useEffect(() => { load(); }, [load]);
  useLivePoll(load, 8_000, !!order && (order.status === 'pending' || order.status === 'expired'));

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const countdown = useCountdown(order?.status === 'pending' ? order.expiresAtMs : null);

  const awaitingAdmin = !!order && (order.status === 'pending' || order.status === 'expired') && (!!order.reportedAtMs || order.hasProof);
  const stepIndex = useMemo(() => {
    if (!order) return 1;
    if (order.status === 'paid') return 4;
    // Rejected and cancelled orders show their own panel, not a payment step.
    if (order.status === 'rejected' || order.status === 'cancelled') return -1;
    if (awaitingAdmin) return 3;
    if (wantsUpload || order.status === 'expired') return 2;
    return 1;
  }, [order, awaitingAdmin, wantsUpload]);

  const copy = async (what: 'amount' | 'code', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    } catch { /* the value is on screen anyway */ }
  };

  const chooseFile = (f: File | undefined) => {
    setError('');
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError('Pilih gambar JPG, PNG, atau WebP.'); return; }
    if (f.size > PROOF_MAX_BYTES) { setError('Ukuran gambar maksimal 5MB.'); return; }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const sendProof = async () => {
    if (!user || !order || !file) return;
    setBusy('upload');
    setError('');
    try {
      const token = await user.getIdToken();
      const form = new FormData();
      form.append('proof', file);
      const res = await fetch(`/api/exam/tokens/orders/${order.id}/proof`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Gagal mengirim bukti');
      setOrder(body.order);
      setFile(null);
      setPreview(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim bukti');
    }
    setBusy(null);
  };

  const reportByEmail = async () => {
    if (!user || !order || order.reportedAtMs) return;
    try {
      const token = await user.getIdToken();
      await fetch(`/api/exam/tokens/orders/${order.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'report' }),
      });
      await load();
    } catch { /* the mail app still opens; the admin can match it by order code */ }
  };

  const cancel = async () => {
    if (!user || !order) return;
    setBusy('cancel');
    setError('');
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/exam/tokens/orders/${order.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Gagal membatalkan order');
      router.push('/exam/tokens');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan order');
      setBusy(null);
      setConfirmCancel(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 size={22} className="animate-spin text-[#4F6EF7]" /></div>;
  }

  if (!order || !payee) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <AlertCircle size={28} className="mx-auto text-[#94A3B8]" />
        <p className="mt-3 text-sm text-[#475569]">{loadError || 'Order tidak ditemukan.'}</p>
        <Link href="/exam/tokens" className="mt-5 inline-flex items-center gap-1.5 rounded-2xl bg-[#4F6EF7] px-5 py-3 text-sm font-bold text-white hover:bg-[#3D5BE0]">
          <ArrowLeft size={15} /> Kembali ke Token
        </Link>
      </div>
    );
  }

  const done = order.status === 'paid';
  const ended = order.status === 'rejected' || order.status === 'cancelled';
  const card = 'rounded-[24px] border border-[#ECE7DF] bg-white';
  const backRow = (
    <div className="mt-6 grid gap-2 sm:grid-cols-2">
      <Link href="/exam/tokens" className="flex items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-white py-3 text-sm font-bold text-[#334155] hover:bg-[#F8FAFC]">
        <ArrowLeft size={16} /> Kembali ke Token
      </Link>
      <Link href="/exam" className="flex items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-white py-3 text-sm font-bold text-[#334155] hover:bg-[#F8FAFC]">
        <Home size={16} /> Ke Beranda
      </Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-xl px-4 pb-40 pt-6 sm:pb-28">
      <div className="flex items-center justify-between gap-3">
        <Link href="/exam/tokens" className="flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white py-2 pl-3 pr-4 text-sm font-semibold text-[#334155] hover:bg-[#F8FAFC]">
          <ArrowLeft size={16} /> Kembali
        </Link>
        <button type="button" onClick={() => copy('code', order.orderCode)} className="flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-[#64748B] hover:bg-white" title="Salin kode order">
          Order {order.orderCode} {copied === 'code' ? <Check size={13} className="text-[#00B84D]" /> : <Copy size={13} />}
        </button>
      </div>

      <h1 className="mt-5 font-display text-[26px] font-extrabold text-[#0F172A]">
        {done ? 'Token sudah masuk' : ended ? (order.status === 'rejected' ? 'Pembayaran ditolak' : 'Order dibatalkan') : 'Bayar token'}
      </h1>

      {!ended && (
        <div className={`${card} mt-4 px-3 py-4`}>
          <Stepper current={stepIndex} done={done} />
        </div>
      )}

      {/* Amount */}
      {!done && !ended && (
        <section className={`${card} mt-3 p-5`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-[#64748B]">Total yang dibayar</p>
              <p className="mt-2"><Amount total={order.totalAmount} unique={order.uniqueCode} /></p>
            </div>
            <button type="button" onClick={() => copy('amount', String(order.totalAmount))} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#EDF1FE] px-3.5 py-2 text-xs font-bold text-[#4F6EF7] hover:bg-[#E0E7FE]">
              {copied === 'amount' ? <Check size={14} /> : <Copy size={14} />}{copied === 'amount' ? 'Tersalin' : 'Salin'}
            </button>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#475569]">
            Angka <span className="font-bold text-[#EA580C]">oranye</span> adalah kode unikmu. Bayar persis sampai digit terakhir supaya admin bisa mengenali pembayaranmu.
          </p>
          {order.status === 'pending' && countdown && !awaitingAdmin && (
            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#FFF7E6] px-4 py-3 text-[13px]">
              <span className="flex items-center gap-2 text-[#92400E]"><Clock size={15} /> Bayar sebelum {dateTime(order.expiresAtMs)}</span>
              <span className="font-display font-extrabold tabular-nums text-[#92400E]">{countdown.text}</span>
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl bg-[#FFF1F2] px-4 py-3 text-sm text-[#BE123C]">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {/* Pay */}
      {stepIndex === 1 && (
        <section className={`${card} mt-3 p-5`}>
          <h2 className="font-display text-base font-extrabold text-[#0F172A]">Scan QRIS</h2>
          <p className="mt-1 text-[13px] text-[#64748B]">Bisa dari GoPay, OVO, DANA, ShopeePay, atau m-banking apa saja.</p>

          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            className="group relative mx-auto mt-5 block w-full max-w-[280px] overflow-hidden rounded-[20px] border border-[#E2E8F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F6EF7]"
            aria-label="Perbesar QRIS"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={payee.qrisImage} alt={`QRIS pembayaran atas nama ${payee.name}`} className="w-full" />
            <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] shadow-md">
              <Maximize2 size={13} className="text-[#4F6EF7]" /> Ketuk untuk perbesar
            </span>
          </button>

          <div className="mt-5 flex items-start gap-3 rounded-2xl bg-[#ECFBF2] px-4 py-3.5 text-[13px] leading-relaxed text-[#065F46]">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#00B84D]" />
            <span>Nama penerima di aplikasimu harus <strong>{payee.merchantName}</strong>. Kalau berbeda, jangan lanjutkan.</span>
          </div>

          <div className="mt-5 border-t border-[#F1EDE6] pt-4">
            <button type="button" onClick={() => setHowOpen((v) => !v)} aria-expanded={howOpen} className="flex w-full items-center justify-between text-left font-display text-sm font-extrabold text-[#0F172A]">
              Cara bayar
              <ChevronDown size={17} className={`text-[#94A3B8] transition-transform ${howOpen ? 'rotate-180' : ''}`} />
            </button>
            {howOpen && (
              <ol className="mt-4 space-y-4">
                {[
                  'Buka aplikasi e-wallet atau m-banking.',
                  'Pilih Scan/Bayar QRIS, lalu arahkan kamera ke kode di atas. Bayar dari HP ini? Simpan QRIS dulu, lalu pilih dari galeri.',
                  `Masukkan nominal persis ${formatRupiah(order.totalAmount)}.`,
                  'Cek nama penerima, selesaikan pembayaran, lalu simpan tangkapan layar buktinya.',
                ].map((text, i) => (
                  <li key={i} className="flex gap-3.5 text-sm leading-relaxed text-[#334155]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-xs font-bold text-[#475569]">{i + 1}</span>
                    <span className="pt-0.5">{text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      )}

      {/* Send proof */}
      {stepIndex === 2 && (
        <section className={`${card} mt-3 p-5`}>
          {order.status === 'expired' && (
            <p className="mb-5 flex items-start gap-2.5 rounded-2xl bg-[#FFF7E6] px-4 py-3 text-[13px] leading-relaxed text-[#92400E]">
              <Clock size={16} className="mt-0.5 shrink-0" />
              Batas waktu order sudah lewat. Kalau kamu sudah terlanjur membayar, kirim buktinya di sini agar admin tetap bisa memprosesnya.
            </p>
          )}
          <h2 className="font-display text-base font-extrabold text-[#0F172A]">Kirim bukti pembayaran</h2>
          <p className="mt-1 text-[13px] text-[#64748B]">Tangkapan layar yang menampilkan nominal dan waktu transaksi.</p>

          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="proof-file" onChange={(e) => chooseFile(e.target.files?.[0])} />

          {preview && file ? (
            <div className="mt-5 overflow-hidden rounded-[20px] border border-[#E2E8F0]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Pratinjau bukti pembayaran" className="max-h-80 w-full bg-[#F8FAFC] object-contain" />
              <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] px-4 py-3">
                <p className="min-w-0 truncate text-[13px] text-[#475569]">{file.name}</p>
                <label htmlFor="proof-file" className="shrink-0 cursor-pointer text-[13px] font-bold text-[#4F6EF7] hover:underline">Ganti gambar</label>
              </div>
            </div>
          ) : (
            <label
              htmlFor="proof-file"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); chooseFile(e.dataTransfer.files?.[0]); }}
              className="mt-5 flex cursor-pointer flex-col items-center rounded-[20px] border-2 border-dashed border-[#C7D2FE] bg-[#F5F7FF] px-6 py-10 text-center hover:border-[#4F6EF7]"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#4F6EF7] shadow-sm"><ImagePlus size={22} /></span>
              <span className="mt-3 text-sm font-bold text-[#0F172A]">Pilih gambar bukti bayar</span>
              <span className="mt-1 text-xs text-[#94A3B8]">JPG, PNG, atau WebP, maksimal 5MB</span>
            </label>
          )}

          <p className="mt-6 text-center text-xs text-[#64748B]">Tidak bisa unggah gambar? Kirim bukti ke {payee.adminEmail}.</p>
          <a
            href={order.contactUrl}
            onClick={reportByEmail}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EDF1FE] py-3 text-sm font-bold text-[#3D5BE0] hover:bg-[#E0E7FD]"
          >
            <Mail size={16} /> Kirim lewat email admin
          </a>

          {order.status === 'pending' && (
            <button type="button" onClick={() => setWantsUpload(false)} className="mx-auto mt-4 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#475569] hover:bg-[#F1F5F9]">
              <RotateCcw size={14} /> Lihat QRIS lagi
            </button>
          )}
        </section>
      )}

      {/* Waiting for admin */}
      {stepIndex === 3 && (
        <section className={`${card} mt-3 p-6`}>
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/topic-chemistry-flask.svg" alt="" className="h-16 w-auto shrink-0" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Pembayaranmu sedang dicek</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                Admin mencocokkan pembayaranmu dengan mutasi QRIS. Setelah divalidasi, token langsung masuk dan halaman ini berubah sendiri. Kamu boleh menutup halaman ini.
              </p>
            </div>
          </div>
          <dl className="mt-6 space-y-2 text-sm">
            <div className="flex items-center justify-between rounded-2xl bg-[#EFF4FF] px-4 py-3">
              <dt className="text-[#475569]">Perkiraan selesai</dt>
              <dd className="font-bold text-[#0F172A]">{VALIDATION_SLA.summary}</dd>
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-[#EFF4FF] px-4 py-3">
              <dt className="text-[#475569]">Jam layanan admin</dt>
              <dd className="font-bold text-[#0F172A]">{VALIDATION_SLA.hours.replace('Layanan validasi ', '')}</dd>
            </div>
            <div className={`flex items-center justify-between rounded-2xl px-4 py-3 ${order.hasProof ? 'bg-[#ECFBF2]' : 'bg-[#FFF7E6]'}`}>
              <dt className="text-[#475569]">Bukti pembayaran</dt>
              {order.hasProof
                ? <dd className="flex items-center gap-1.5 font-bold text-[#047857]"><CheckCircle2 size={15} /> Terkirim {dateTime(order.proofUploadedAtMs)}</dd>
                : <dd className="font-bold text-[#92400E]">Lewat email</dd>}
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <label htmlFor="proof-file-again" className="flex cursor-pointer items-center gap-2 rounded-full border border-[#E2E8F0] px-4 py-2 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]">
              <Upload size={14} /> {order.hasProof ? 'Ganti bukti' : 'Unggah bukti juga'}
            </label>
            <input id="proof-file-again" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { chooseFile(e.target.files?.[0]); setWantsUpload(true); }} />
            <a href={order.contactUrl} className="flex items-center gap-2 rounded-full border border-[#E2E8F0] px-4 py-2 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]">
              <Mail size={14} className="text-[#4F6EF7]" /> Email admin
            </a>
          </div>
          {preview && file && (
            <div className="mt-4 overflow-hidden rounded-[20px] border border-[#E2E8F0]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Pratinjau bukti baru" className="max-h-60 w-full bg-[#F8FAFC] object-contain" />
              <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] px-4 py-3">
                <p className="min-w-0 truncate text-[13px] text-[#475569]">{file.name}</p>
                <button type="button" onClick={sendProof} disabled={busy !== null} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#4F6EF7] px-4 py-2 text-[13px] font-bold text-white hover:bg-[#3D5BE0] disabled:opacity-60">
                  {busy === 'upload' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Kirim bukti
                </button>
              </div>
            </div>
          )}
          {backRow}
        </section>
      )}

      {/* Paid */}
      {done && (
        <section className={`${card} mt-3 p-6`}>
          <div className="flex items-center gap-4 rounded-[20px] bg-[#ECFBF2] p-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#00B84D] text-white">
              <Check size={28} strokeWidth={3} />
            </span>
            <div>
              <p className="font-display text-3xl font-black leading-none text-[#0F172A]">+{order.quantity} token</p>
              <p className="mt-1.5 text-sm text-[#065F46]">Masuk ke saldomu, divalidasi {dateTime(order.reviewedAtMs)}.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Link href="/exam" className="flex items-center justify-center gap-2 rounded-2xl bg-[#4F6EF7] py-3 text-sm font-bold text-white hover:bg-[#3D5BE0]">
              Mulai ujian
            </Link>
            <Link href={`/exam/tokens/invoice/${order.id}`} className="flex items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-white py-3 text-sm font-bold text-[#334155] hover:bg-[#F8FAFC]">
              <FileText size={16} /> Lihat invoice
            </Link>
          </div>
          <Link href="/exam/tokens" className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#475569] hover:bg-[#F1F5F9]">
            <ArrowLeft size={14} /> Kembali ke Token
          </Link>
        </section>
      )}

      {/* Rejected / cancelled */}
      {ended && (
        <section className={`${card} mt-4 p-6`}>
          <div className="flex items-start gap-4">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${order.status === 'rejected' ? 'bg-[#FFF1F2] text-[#E11D48]' : 'bg-[#F1F5F9] text-[#64748B]'}`}>
              <XCircle size={24} />
            </span>
            <div className="text-sm leading-relaxed text-[#475569]">
              {order.status === 'rejected' ? (
                <>
                  <p>Admin tidak dapat mencocokkan pembayaran ini.</p>
                  {order.reviewNote && <p className="mt-2 rounded-2xl bg-[#FFF1F2] px-4 py-3 text-[#BE123C]">Alasan: {order.reviewNote}</p>}
                  <p className="mt-2 text-[13px] text-[#64748B]">Kalau kamu yakin sudah membayar, hubungi admin dengan kode order {order.orderCode}.</p>
                </>
              ) : (
                <p>Order ini sudah dibatalkan dan tidak bisa dibayar lagi.</p>
              )}
            </div>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Link href="/exam/tokens" className="flex items-center justify-center gap-2 rounded-2xl bg-[#4F6EF7] py-3 text-sm font-bold text-white hover:bg-[#3D5BE0]">
              Buat order baru
            </Link>
            <a href={order.contactUrl} className="flex items-center justify-center gap-2 rounded-2xl bg-[#EDF1FE] py-3 text-sm font-bold text-[#3D5BE0]">
              <Mail size={16} /> Email admin
            </a>
          </div>
        </section>
      )}

      {/* Order summary */}
      <section className={`${card} mt-3`}>
        <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen} className="flex w-full items-center justify-between px-5 py-4 text-left">
          <span className="font-display text-sm font-extrabold text-[#0F172A]">Rincian pesanan</span>
          <span className="flex items-center gap-2 text-[13px] text-[#64748B]">{order.quantity} token <ChevronDown size={17} className={`text-[#94A3B8] transition-transform ${summaryOpen ? 'rotate-180' : ''}`} /></span>
        </button>
        {summaryOpen && (
          <dl className="space-y-3 border-t border-[#F1EDE6] px-5 py-4 text-sm">
            <div className="flex justify-between"><dt className="text-[#475569]">Paket {order.quantity} token</dt><dd className="tabular-nums text-[#0F172A]">{formatRupiah(order.baseAmount)}</dd></div>
            <div className="flex justify-between"><dt className="text-[#475569]">Kode unik</dt><dd className="tabular-nums text-[#EA580C]">{formatRupiah(order.uniqueCode)}</dd></div>
            <div className="flex justify-between border-t border-[#F1EDE6] pt-3 font-bold"><dt className="text-[#0F172A]">Total</dt><dd className="tabular-nums text-[#0F172A]">{formatRupiah(order.totalAmount)}</dd></div>
            <div className="flex justify-between pt-1 text-[13px]"><dt className="text-[#94A3B8]">Dibuat</dt><dd className="text-[#475569]">{dateTime(order.createdAtMs)}</dd></div>
            <div className="flex justify-between text-[13px]"><dt className="text-[#94A3B8]">Penerima</dt><dd className="text-[#475569]">{payee.name}, lewat QRIS</dd></div>
          </dl>
        )}
      </section>

      {order.status === 'pending' && !order.reportedAtMs && (
        <button type="button" onClick={() => setConfirmCancel(true)} disabled={busy !== null} className="mx-auto mt-5 block rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#E11D48] hover:bg-[#FFF1F2] disabled:opacity-50">
          Batalkan order
        </button>
      )}

      <p className="mt-5 text-center text-xs leading-relaxed text-[#94A3B8]">
        Butuh bantuan? Email admin di {payee.adminEmail}. Baca juga{' '}
        <Link href="/terms#pembelian-token" className="font-semibold text-[#4F6EF7] hover:underline">ketentuan pembelian dan refund</Link>.
      </p>

      {/* Sticky action on phones, inline on larger screens */}
      {(stepIndex === 1 || (stepIndex === 2 && file)) && (
        <div className="fixed inset-x-0 bottom-14 z-40 border-t border-[#ECE7DF] bg-white px-4 py-3 sm:static sm:mt-5 sm:border-0 sm:bg-transparent sm:p-0">
          <div className="mx-auto max-w-xl">
            {stepIndex === 1 ? (
              <button type="button" onClick={() => setWantsUpload(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#4F6EF7] py-4 text-[15px] font-bold text-white hover:bg-[#3D5BE0]">
                Saya sudah bayar
              </button>
            ) : (
              <button type="button" onClick={sendProof} disabled={busy !== null} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#4F6EF7] py-4 text-[15px] font-bold text-white hover:bg-[#3D5BE0] disabled:opacity-60">
                {busy === 'upload' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {busy === 'upload' ? 'Mengirim...' : 'Kirim bukti pembayaran'}
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCancel}
        tone="danger"
        title={`Batalkan order ${order.orderCode}?`}
        confirmLabel="Ya, batalkan"
        cancelLabel="Jangan batalkan"
        busy={busy === 'cancel'}
        onConfirm={cancel}
        onClose={() => setConfirmCancel(false)}
      >
        Kalau kamu sudah membayar, jangan batalkan. Kirim bukti pembayaran saja supaya token bisa diproses.
      </ConfirmDialog>

      {zoomOpen && <QrisLightbox src={payee.qrisImage} payee={payee.merchantName} onClose={() => setZoomOpen(false)} />}
    </div>
  );
};

export default CheckoutPage;
