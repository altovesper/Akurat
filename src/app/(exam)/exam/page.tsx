'use client';

import { FC, useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  KeyRound, AlertCircle, Loader2, Clock, WifiOff, CheckCircle2, Award, Shield, Calendar, FileText,
  ChevronRight, Coins, Hourglass, Layers, Timer, UserRound, Wifi, Maximize, BookOpenCheck, Circle,
} from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { useExamAuth } from '@/context/ExamAuthContext';
import { ExamAuthGuard } from '@/components/exam/ExamAuthGuard';

type Step = 'dashboard' | 'confirm' | 'waiting';

interface ExamInfo {
  id: string;
  title: string;
  code: string;
  totalStages: number;
  questionsPerStage: number;
  durationPerStage: number;
  breakDuration: number;
  sessionId?: string;
}

interface Preview { cost: number; balance: number | null; startsNow: boolean }

interface HistoryItem {
  sessionId: string;
  examTitle: string;
  finalScore: number | null;
  predikat: string | null;
  resultsReleased?: boolean;
  completedAt: { _seconds?: number; seconds?: number } | null;
}

interface Announcement {
  id: string;
  title: string;
  description: string;
  totalStages: number;
  questionsPerStage: number;
  durationPerStage: number;
  breakDuration: number;
  createdAt: { _seconds?: number; seconds?: number } | null;
  scheduledAt?: string | null;
}

interface TokenState {
  paywallEnabled: boolean;
  joinCost: number;
  tokenBalance: number;
  orders: Array<{ id: string; status: string; quantity: number; reportedAtMs: number | null; hasProof: boolean }>;
}

const PREDIKAT_STYLES: Record<string, string> = {
  Istimewa: 'text-blue-700 bg-blue-50 ring-blue-200',
  Unggul: 'text-blue-700 bg-blue-50 ring-blue-200',
  Madya: 'text-amber-700 bg-amber-50 ring-amber-200',
  Semenjana: 'text-orange-700 bg-orange-50 ring-orange-200',
  Terbatas: 'text-rose-700 bg-rose-50 ring-rose-200',
};

const secondsOf = (t: { _seconds?: number; seconds?: number } | null) => (t?._seconds ?? t?.seconds) as number | undefined;
const longDate = (secs: number | undefined) =>
  typeof secs === 'number' ? new Date(secs * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

const toExamInfo = (exam: Record<string, unknown>, sessionId?: string): ExamInfo => ({
  id: String(exam.id),
  title: String(exam.title ?? 'Ujian'),
  code: String(exam.code ?? ''),
  totalStages: Number(exam.totalStages ?? 0),
  questionsPerStage: Number(exam.questionsPerStage ?? 0),
  durationPerStage: Number(exam.durationPerStage ?? 30),
  breakDuration: Number(exam.breakDuration ?? 10),
  sessionId,
});

const ExamDashboardContent: FC = () => {
  const router = useRouter();
  const { user, examUser, loading: authLoading, refreshProfile } = useExamAuth();

  const [step, setStep] = useState<Step>('dashboard');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [online, setOnline] = useState(true);
  const [examInfo, setExamInfo] = useState<ExamInfo | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [openAnnouncement, setOpenAnnouncement] = useState<string | null>(null);
  const [tokens, setTokens] = useState<TokenState | null>(null);
  const [waitingCount, setWaitingCount] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchDashboard = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [histRes, schedRes, tokRes] = await Promise.all([
        fetch('/api/msat/history', { headers }),
        fetch('/api/exam/scheduled', { headers }),
        fetch('/api/exam/tokens', { headers }),
      ]);
      if (histRes.ok) setHistory(((await histRes.json()).history ?? []) as HistoryItem[]);
      if (schedRes.ok) setAnnouncements(((await schedRes.json()).exams ?? []) as Announcement[]);
      if (tokRes.ok) setTokens(await tokRes.json());
    } catch { /* keep what is on screen */ }
  }, [user]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const go = () => setOnline(true);
    const goOff = () => setOnline(false);
    window.addEventListener('online', go);
    window.addEventListener('offline', goOff);
    return () => { window.removeEventListener('online', go); window.removeEventListener('offline', goOff); };
  }, []);

  const handleBack = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    setStep('dashboard');
    setExamInfo(null);
    setPreview(null);
    setError('');
  }, []);

  // Waiting room: move on as soon as the admin starts the exam.
  useEffect(() => {
    if (step !== 'waiting' || !examInfo?.sessionId || !user) return;
    pollRef.current = setInterval(async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/msat/sessions/${examInfo.sessionId}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const data = await res.json();
        setWaitingCount(data.waitingCount ?? 0);
        if (data.status === 'in_progress' || data.examStarted) {
          clearInterval(pollRef.current!);
          router.push(`/exam/session/${examInfo.sessionId}`);
        }
        if (data.status === 'abandoned' || data.status === 'completed') {
          clearInterval(pollRef.current!);
          handleBack();
        }
      } catch { /* try again on the next tick */ }
    }, 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [step, examInfo, user, router, handleBack]);

  const routeExisting = (data: Record<string, unknown>) => {
    const sessionId = String(data.sessionId);
    if (data.status === 'completed') router.push(`/exam/results/${sessionId}`);
    else if (data.status === 'on_break') router.push(`/exam/break/${sessionId}`);
    else if (data.status === 'in_progress') router.push(`/exam/session/${sessionId}`);
    else if (data.status === 'waiting') {
      setExamInfo(toExamInfo(data.exam as Record<string, unknown>, sessionId));
      setStep('waiting');
    }
  };

  const postJoin = async (body: Record<string, unknown>) => {
    const token = await user!.getIdToken();
    const res = await fetch('/api/msat/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return { res, data: await res.json().catch(() => ({})) };
  };

  // Step 1: check the code. Nothing is created and no token is spent yet.
  const handleValidate = async () => {
    if (!code.trim() || !user) return;
    setChecking(true);
    setError('');
    try {
      const { res, data } = await postJoin({ code: code.trim().toUpperCase(), preview: true });
      if (!res.ok) { setError(data.error || 'Kode tidak valid'); setChecking(false); return; }
      if (data.resumed) { routeExisting(data); return; }
      setExamInfo(toExamInfo(data.exam));
      setPreview({ cost: data.cost ?? 0, balance: data.balance ?? null, startsNow: !!data.startsNow });
      setStep('confirm');
    } catch {
      setError('Terjadi kesalahan. Coba lagi.');
    }
    setChecking(false);
  };

  // Step 2: the participant agreed. This is where the token is used.
  const handleConfirmJoin = async () => {
    if (!examInfo || !user) return;
    setJoining(true);
    setError('');
    try {
      const { res, data } = await postJoin({ code: examInfo.code });
      if (!res.ok) { setError(data.error || 'Gagal masuk ujian'); setJoining(false); return; }
      void refreshProfile();
      if (data.resumed || data.status === 'in_progress') { routeExisting({ ...data, status: data.status }); return; }
      setExamInfo(toExamInfo(data.exam, data.sessionId));
      setStep('waiting');
    } catch {
      setError('Terjadi kesalahan. Coba lagi.');
    }
    setJoining(false);
  };

  if (authLoading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 size={22} className="animate-spin text-[#4F6EF7]" /></div>;
  }

  const firstName = examUser?.displayName?.split(' ')[0] ?? 'Peserta';
  const isVerified = examUser?.verificationStatus === 'verified';
  const profileComplete = !!(examUser?.displayName && examUser?.identityNumber && examUser?.institution && examUser?.photoURL);
  const balance = tokens?.tokenBalance ?? examUser?.tokenBalance ?? 0;
  const paywall = tokens?.paywallEnabled ?? false;
  const joinCost = tokens?.joinCost ?? 1;
  const enoughTokens = !paywall || balance >= joinCost;
  const pendingOrder = tokens?.orders.find((o) => o.status === 'pending');
  const lastExam = history?.[0] ?? null;
  const completedCount = history?.length ?? 0;

  /* ---------- Confirmation ---------- */
  if (step === 'confirm' && examInfo && preview) {
    const totalQuestions = examInfo.questionsPerStage * examInfo.totalStages;
    const totalTime = examInfo.durationPerStage * examInfo.totalStages;
    return (
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#0F172A]/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
          <div className="px-6 pb-2 pt-6">
            <h2 id="confirm-title" className="mt-1 font-display text-xl font-extrabold text-[#0F172A]">{examInfo.title}</h2>
            <p className="mt-1 text-[13px] text-[#64748B]">Kode ujian {examInfo.code}</p>
          </div>

          <div className="space-y-4 px-6 py-4">
            <div className="grid grid-cols-3 gap-2">
              {[
                { icon: FileText, value: `${totalQuestions}`, label: 'soal' },
                { icon: Timer, value: `${totalTime}`, label: 'menit' },
                { icon: Layers, value: `${examInfo.totalStages}`, label: 'tahap' },
              ].map(({ icon: Icon, value, label }) => (
                <div key={label} className="rounded-2xl bg-[#F7F5F2] px-3 py-3 text-center ring-1 ring-[#ECE7DF]">
                  <Icon size={16} className="mx-auto text-[#4F6EF7]" />
                  <p className="mt-1 font-display text-lg font-extrabold leading-none text-[#0F172A]">{value}</p>
                  <p className="mt-0.5 text-[10px] text-[#475569]">{label}</p>
                </div>
              ))}
            </div>
            <p className="text-center text-[11px] text-[#475569]">{examInfo.durationPerStage} menit per tahap, istirahat {examInfo.breakDuration} menit di antara tahap</p>

            {preview.cost > 0 ? (
              <div className="flex items-center justify-between rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-100">
                <div className="flex items-center gap-2.5">
                  <Coins size={18} className="text-amber-600" />
                  <div>
                    <p className="text-sm font-bold text-amber-900">Memakai {preview.cost} token</p>
                    <p className="text-[11px] text-amber-700">Tidak dikembalikan setelah kamu masuk ujian.</p>
                  </div>
                </div>
                <p className="text-right text-[11px] text-amber-800">Saldo<br /><strong className="text-sm">{preview.balance} → {(preview.balance ?? 0) - preview.cost}</strong></p>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-100">
                <CheckCircle2 size={18} className="text-emerald-600" /> Ujian ini gratis, tidak memakai token.
              </div>
            )}

            <div className="rounded-2xl bg-[#F7F5F2] px-4 py-3.5 ring-1 ring-[#ECE7DF]">
              <p className="flex items-center gap-2 text-xs font-bold text-[#0F172A]"><Shield size={14} className="text-[#4F6EF7]" /> Sebelum mulai</p>
              <ul className="mt-2.5 space-y-2 text-xs text-[#374151]">
                {[
                  { icon: Maximize, text: 'Ujian berjalan dalam layar penuh.' },
                  { icon: AlertCircle, text: 'Jangan pindah tab/aplikasi. Lebih dari 3 kali, ujian berakhir otomatis.' },
                  { icon: BookOpenCheck, text: 'Jawaban yang sudah dikumpulkan tidak bisa diubah.' },
                  { icon: Wifi, text: 'Pastikan internet stabil dan baterai cukup.' },
                ].map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-2"><Icon size={14} className="mt-0.5 shrink-0 text-[#64748B]" />{text}</li>
                ))}
              </ul>
            </div>

            {error && <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-xs text-red-700"><AlertCircle size={14} /> {error}</p>}
          </div>

          <div className="flex gap-3 border-t border-[#F1EDE6] px-6 py-4">
            <button onClick={handleBack} disabled={joining} className="flex-1 rounded-xl border border-[#ECE7DF] py-3 text-sm font-semibold text-[#475569] hover:bg-[#F7F5F2] disabled:opacity-50">
              Batal
            </button>
            <button onClick={handleConfirmJoin} disabled={joining || !online} className="flex flex-[1.4] items-center justify-center gap-2 rounded-xl bg-[#4F6EF7] py-3 text-sm font-bold text-white hover:bg-[#3D5BE0] disabled:opacity-60">
              {joining ? <Loader2 size={16} className="animate-spin" /> : null}
              {joining ? 'Masuk...' : preview.startsNow ? 'Mulai ujian' : 'Masuk ruang tunggu'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- Waiting room ---------- */
  if (step === 'waiting' && examInfo) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-3xl bg-white p-7 text-center ring-1 ring-[#ECE7DF]">
          <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EDF1FE] text-[#4F6EF7]">
            <Hourglass size={26} className="relative" />
          </span>
          <h1 className="mt-5 font-display text-xl font-extrabold text-[#0F172A]">Ruang tunggu</h1>
          <p className="mt-1.5 text-sm text-[#475569]">Ujian dimulai saat admin menekan mulai. Halaman ini akan pindah sendiri.</p>

          <div className="mt-6 rounded-2xl bg-[#F7F5F2] px-4 py-3.5 text-left ring-1 ring-[#ECE7DF]">
            <p className="text-sm font-bold text-[#0F172A]">{examInfo.title}</p>
            <p className="mt-1 text-xs text-[#475569]">
              {examInfo.questionsPerStage * examInfo.totalStages} soal dalam {examInfo.totalStages} tahap, {examInfo.durationPerStage} menit per tahap
            </p>
          </div>
          <p className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#4F6EF7]">
            <Wifi size={14} aria-hidden="true" />
            {waitingCount > 1 ? `${waitingCount} peserta sedang menunggu` : 'Terhubung, jangan tutup halaman ini'}
          </p>
        </div>

        <ul className="mt-4 space-y-2 rounded-2xl bg-white p-4 text-xs text-[#374151] ring-1 ring-[#ECE7DF]">
          <li className="flex items-center gap-2"><Wifi size={14} className="text-[#64748B]" /> Internet stabil, matikan mode hemat data jika lambat.</li>
          <li className="flex items-center gap-2"><Maximize size={14} className="text-[#64748B]" /> Tutup aplikasi lain dan siapkan tempat yang tenang.</li>
        </ul>

        <button onClick={handleBack} className="mt-4 w-full rounded-xl py-2.5 text-xs font-semibold text-[#475569] hover:bg-white">
          Kembali ke beranda (kamu tetap terdaftar)
        </button>
      </div>
    );
  }

  /* ---------- Dashboard ---------- */
  const checklist = [
    { done: profileComplete, label: 'Lengkapi profil', hint: 'Nama, identitas, institusi, dan foto untuk sertifikat.', href: '/exam/profile' },
    { done: enoughTokens, label: paywall ? `Punya minimal ${joinCost} token` : 'Token tidak diperlukan saat ini', hint: paywall ? `Saldo kamu ${balance} token.` : 'Ujian sedang gratis.', href: '/exam/tokens' },
    { done: false, label: 'Masukkan kode ujian', hint: 'Kode diberikan oleh penyelenggara.', href: null },
  ];
  const showChecklist = !profileComplete || !enoughTokens || completedCount === 0;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-6 sm:pt-10">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">Halo, {firstName}</h1>
          <p className="mt-1 text-sm text-[#475569]">Masukkan kode ujian dari penyelenggara untuk mulai.</p>
        </div>
        <span className={`mt-1 hidden shrink-0 items-center gap-1.5 rounded px-3 py-1 text-[11px] font-bold sm:flex ${isVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
          {isVerified ? <CheckCircle2 size={13} /> : <Clock size={13} />} {isVerified ? 'Akun terverifikasi' : 'Belum terverifikasi'}
        </span>
      </header>

      {pendingOrder && (
        <Link href={`/exam/tokens/checkout/${pendingOrder.id}`} className="mt-5 flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-100 transition hover:ring-amber-300">
          <Hourglass size={18} className="shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1 text-sm text-amber-900">
            {pendingOrder.reportedAtMs || pendingOrder.hasProof
              ? <><strong>Pembelian {pendingOrder.quantity} token</strong> sedang divalidasi admin.</>
              : <><strong>Pembelian {pendingOrder.quantity} token</strong> belum dibayar.</>}
          </span>
          <span className="flex shrink-0 items-center gap-0.5 text-xs font-bold text-amber-800">Lihat <ChevronRight size={15} /></span>
        </Link>
      )}

      {/* Start exam */}
      <section className="mt-6 overflow-hidden rounded-[28px] border border-[#ECE7DF] bg-white">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#4F6EF7] to-[#38BDF8] px-6 pb-6 pt-6 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/topic-chemistry-flask.svg" alt="" className="pointer-events-none absolute right-6 top-6 hidden h-24 w-auto sm:block" />
          <label htmlFor="exam-code" className="font-display text-xl font-extrabold">Punya kode ujian?</label>
          <p className="mt-1 text-sm text-white/85">Ketik kode dari penyelenggara, lalu tekan Lanjut.</p>
          <div className="relative mt-4 flex flex-col gap-2.5 sm:flex-row sm:pr-24">
            <input
              id="exam-code"
              ref={inputRef}
              value={code}
              onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); setError(''); }}
              onKeyDown={(e) => e.key === 'Enter' && handleValidate()}
              placeholder="XXXX-XXXX"
              maxLength={9}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-2xl border-0 bg-white px-5 py-4 text-center font-mono text-2xl font-bold tracking-[0.25em] text-[#0F172A] outline-none ring-4 ring-transparent transition placeholder:font-normal placeholder:tracking-[0.2em] placeholder:text-[#CBD5E1] focus:ring-white/30 sm:text-left"
            />
            <button
              onClick={handleValidate}
              disabled={checking || code.trim().length < 4 || !online}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#0F172A] px-6 py-4 text-sm font-bold text-white transition hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checking ? <Loader2 size={17} className="animate-spin" /> : <KeyRound size={17} />}
              {checking ? 'Memeriksa...' : 'Lanjut'}
            </button>
          </div>
          {error && step === 'dashboard' && (
            <p role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold"><AlertCircle size={14} /> {error}</p>
          )}
          {!online && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold"><WifiOff size={13} /> Kamu sedang offline.</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 text-[13px]">
          <span className="text-[#475569]">
            {paywall
              ? <>Satu ujian memakai <strong className="text-[#0F172A]">{joinCost} token</strong>. Saldomu <strong className="text-[#0F172A]">{balance}</strong>.</>
              : <>Saat ini ujian <strong className="text-emerald-700">gratis</strong>.</>}
          </span>
          {paywall && !enoughTokens && (
            <Link href="/exam/tokens" className="rounded-full bg-[#EDF1FE] px-3.5 py-1.5 font-bold text-[#4F6EF7] hover:bg-[#E0E7FE]">Beli token</Link>
          )}
        </div>
      </section>

      {/* Readiness */}
      {showChecklist && (
        <section className="mt-4 rounded-[24px] border border-[#ECE7DF] bg-white p-5" aria-labelledby="ready-title">
          <h2 id="ready-title" className="font-display text-lg font-extrabold text-[#0F172A]">Sebelum ujian pertama</h2>
          <ol className="mt-3 space-y-1">
            {checklist.map((item) => {
              const body = (
                <>
                  {item.done
                    ? <CheckCircle2 size={20} className="shrink-0 text-emerald-500" />
                    : <Circle size={20} className="shrink-0 text-[#CBD5E1]" />}
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold ${item.done ? 'text-[#475569] line-through decoration-[#CBD5E1]' : 'text-[#0F172A]'}`}>{item.label}</span>
                    <span className="mt-0.5 block text-[13px] text-[#94A3B8]">{item.hint}</span>
                  </span>
                  {!item.done && item.href && <ChevronRight size={16} className="shrink-0 text-[#9CA3AF]" />}
                </>
              );
              return (
                <li key={item.label}>
                  {!item.done && item.href
                    ? <Link href={item.href} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-[#F7F5F2]">{body}</Link>
                    : <div className="flex items-center gap-3 px-3 py-3">{body}</div>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Summary */}
      <section className="mt-4 grid gap-2.5 rounded-[24px] border border-[#ECE7DF] bg-white p-3 sm:grid-cols-3">
        {[
          { href: '/exam/tokens', icon: Coins, tint: 'bg-[#EFF4FF]', iconTint: 'bg-white text-[#4F6EF7]', value: String(balance), label: 'Saldo token' },
          { href: '/exam/history', icon: BookOpenCheck, tint: 'bg-[#ECFBF2]', iconTint: 'bg-white text-[#00A344]', value: history ? String(completedCount) : '–', label: 'Ujian selesai' },
          { href: '/exam/certificates', icon: Award, tint: 'bg-[#FFF7E6]', iconTint: 'bg-white text-[#D97706]', value: lastExam?.predikat ?? '–', label: 'Predikat terakhir' },
        ].map(({ href, icon: Icon, tint, iconTint, value, label }) => (
          <Link key={href} href={href} className={`flex items-center gap-3 rounded-[18px] px-4 py-3.5 ${tint} hover:brightness-[0.98]`}>
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTint}`}><Icon size={18} /></span>
            <span className="min-w-0">
              <span className="block text-[13px] text-[#475569]">{label}</span>
              <span className="block truncate font-display text-lg font-extrabold leading-tight text-[#0F172A]">{value}</span>
            </span>
          </Link>
        ))}
      </section>

      {/* Last exam */}
      {lastExam && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Ujian terakhir</h2>
            <Link href="/exam/history" className="text-xs font-bold text-[#4F6EF7] hover:underline">Semua riwayat</Link>
          </div>
          <Link href={`/exam/results/${lastExam.sessionId}`} className="group flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EDF1FE] font-display text-lg font-black text-[#4F6EF7]">
              {lastExam.finalScore ?? '–'}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-[#0F172A]">{lastExam.examTitle}</span>
              <span className="block text-xs text-[#9CA3AF]">{longDate(secondsOf(lastExam.completedAt))}</span>
            </span>
            {lastExam.predikat
              ? <span className={`rounded px-2.5 py-1 text-[10px] font-bold ring-1 ${PREDIKAT_STYLES[lastExam.predikat] ?? 'bg-gray-50 text-gray-600 ring-gray-200'}`}>{lastExam.predikat}</span>
              : <span className="rounded bg-gray-50 px-2.5 py-1 text-[10px] font-bold text-gray-500 ring-1 ring-gray-200">Hasil belum dirilis</span>}
            <ChevronRight size={16} className="shrink-0 text-[#CBD5E1] transition-transform group-hover:translate-x-0.5" />
          </Link>
        </section>
      )}

      {/* Announcements */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Jadwal ujian</h2>
          {announcements.length > 0 && <span className="text-[11px] text-[#9CA3AF]">{Math.min(announcements.length, 5)} terbaru</span>}
        </div>

        {announcements.length === 0 ? (
          <EmptyState compact tone="blue" icon={<Calendar size={28} />} title="Belum ada jadwal" description="Jadwal ujian akan muncul di sini setelah penyelenggara mengumumkannya." />
        ) : (
          <div className="space-y-2.5">
            {announcements.slice(0, 5).map((item) => {
              const isOpen = openAnnouncement === item.id;
              const when = item.scheduledAt ? new Date(item.scheduledAt) : null;
              const upcoming = when ? when.getTime() > Date.now() : false;
              return (
                <div key={item.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#ECE7DF]">
                  <button onClick={() => setOpenAnnouncement(isOpen ? null : item.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#FAF8F5]">
                    {when ? (
                      <span className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl ${upcoming ? 'bg-[#4F6EF7] text-white' : 'bg-[#EDF1FE] text-[#4F6EF7]'}`}>
                        <span className="text-[10px] font-bold leading-none">{when.toLocaleDateString('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' })}</span>
                        <span className="font-display text-lg font-black leading-none">{when.toLocaleDateString('id-ID', { day: 'numeric', timeZone: 'Asia/Jakarta' })}</span>
                      </span>
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EDF1FE] text-[#4F6EF7]"><Calendar size={18} /></span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-[#0F172A]">{item.title}</span>
                        {upcoming && <span className="shrink-0 rounded bg-[#ECFBF2] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">Akan datang</span>}
                      </span>
                      <span className="mt-0.5 block text-xs text-[#475569]">
                        {when
                          ? `${when.toLocaleString('id-ID', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB`
                          : `Diumumkan ${longDate(secondsOf(item.createdAt))}`}
                      </span>
                    </span>
                    <ChevronRight size={16} className={`shrink-0 text-[#9CA3AF] transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="border-t border-[#F1EDE6] px-4 pb-4 pt-3">
                      {item.description && <p className="text-sm leading-6 text-[#475569]">{item.description}</p>}
                      <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold text-[#475569]">
                        <span className="flex items-center gap-1 rounded bg-[#F7F5F2] px-2.5 py-1"><FileText size={12} /> {item.questionsPerStage * item.totalStages} soal</span>
                        <span className="flex items-center gap-1 rounded bg-[#F7F5F2] px-2.5 py-1"><Clock size={12} /> {item.durationPerStage * item.totalStages} menit</span>
                        <span className="flex items-center gap-1 rounded bg-[#F7F5F2] px-2.5 py-1"><Layers size={12} /> {item.totalStages} tahap</span>
                      </div>
                      <p className="mt-3 rounded-xl bg-[#F7F5F2] px-3 py-2.5 text-[11px] text-[#475569]">Kode akses dibagikan oleh penyelenggara menjelang ujian dimulai.</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

    </div>
  );
};

const ExamDashboard: FC = () => (
  <ExamAuthGuard>
    <ExamDashboardContent />
  </ExamAuthGuard>
);

export default ExamDashboard;
