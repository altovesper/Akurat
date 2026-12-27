'use client';

import { FC, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Target, Brain, BookOpen, Lightbulb, TrendingUp,
  Loader2, ChevronRight, ArrowLeft, CheckCircle2, XCircle, Award, BarChart3,
  Clock3, ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import type { MSATConclusions, MSATStageResponse } from '@/types/msat';
import { PREDIKAT_COLORS, type PredikatName } from '@/types/msat';

interface ResultsData {
  finalScore: number;
  predikat: string;
  peringkat: number;
  stagePath: string[];
  conclusions: MSATConclusions;
  stageResponses: MSATStageResponse[];
  anomalyFlags: string[];
  certificateGenerated?: boolean;
}

const DIFF_LABELS: Record<string, string> = { rendah: 'Rendah', medium: 'Medium', tinggi: 'Tinggi' };
const DIFF_COLORS: Record<string, string> = { rendah: 'text-emerald-600 bg-emerald-50', medium: 'text-amber-600 bg-amber-50', tinggi: 'text-blue-600 bg-blue-50' };

const DOMAIN_CONFIG = {
  knowing: { icon: BookOpen, label: 'Pemahaman Konsep', sublabel: 'Knowing', color: 'text-blue-600', bg: 'bg-blue-50', ring: 'ring-blue-100', barColor: 'bg-blue-500' },
  applying: { icon: Target, label: 'Penerapan Konsep', sublabel: 'Applying', color: 'text-blue-600', bg: 'bg-blue-50', ring: 'ring-blue-100', barColor: 'bg-blue-500' },
  reasoning: { icon: Lightbulb, label: 'Penalaran Konsep', sublabel: 'Reasoning', color: 'text-pink-600', bg: 'bg-pink-50', ring: 'ring-pink-100', barColor: 'bg-pink-500' },
};

const END_REASON_TEXT: Record<string, string> = {
  timeout: 'Sesi ini melewati batas waktu, jadi jawaban yang terakhir tersimpan yang dinilai. Hasil tampil setelah admin merilisnya.',
  tab_violations: 'Ujian dihentikan karena kamu terlalu sering keluar dari halaman ujian. Hasil tampil setelah admin meninjaunya.',
  admin: 'Ujian ini dihentikan oleh pengawas. Hasil tampil setelah admin meninjaunya.',
};

function getScoreColor(score: number): string {
  if (score >= 75) return 'text-emerald-600';
  if (score >= 50) return 'text-amber-600';
  return 'text-rose-600';
}

function getLevelBadge(level: string): { text: string; color: string; bg: string } {
  if (level === 'Tinggi') return { text: 'Tinggi', color: 'text-emerald-700', bg: 'bg-emerald-50 ring-emerald-200' };
  if (level === 'Sedang') return { text: 'Sedang', color: 'text-amber-700', bg: 'bg-amber-50 ring-amber-200' };
  return { text: 'Rendah', color: 'text-rose-700', bg: 'bg-rose-50 ring-rose-200' };
}

const ExamResultsPage: FC = () => {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [results, setResults] = useState<ResultsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [waitingForRelease, setWaitingForRelease] = useState(false);
  const [endReason, setEndReason] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | undefined;

    const checkResults = async (finalizeIfHeld: boolean): Promise<boolean> => {
      try {
        const idToken = await user.getIdToken();
        const sessionRes = await fetch(`/api/msat/sessions/${id}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!sessionRes.ok) { router.push('/exam'); return false; }
        const sessionData = await sessionRes.json();

        if (sessionData.status !== 'completed') {
          if (sessionData.status === 'on_break') router.push(`/exam/break/${id}`);
          else router.push(`/exam/session/${id}`);
          return false;
        }

        if (!cancelled) setEndReason(typeof sessionData.terminatedReason === 'string' ? sessionData.terminatedReason : null);

        if (!sessionData.resultsReleased && !finalizeIfHeld) {
          if (!cancelled) {
            setWaitingForRelease(true);
            setLoading(false);
          }
          return true;
        }

        const completeRes = await fetch(`/api/msat/sessions/${id}/complete`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (completeRes.ok) {
          const data = await completeRes.json();
          if (data.pendingRelease) {
            if (!cancelled) setWaitingForRelease(true);
            return true;
          }
          if (!cancelled) {
            setResults(data);
            setWaitingForRelease(false);
          }
          return false;
        }
      } catch { /* ignore */ }
      return true;
    };

    const init = async () => {
      const shouldPoll = await checkResults(true);
      if (!cancelled) setLoading(false);
      if (shouldPoll && !cancelled) {
        pollTimer = setInterval(async () => {
          const stillWaiting = await checkResults(false);
          if (!stillWaiting && pollTimer) clearInterval(pollTimer);
        }, 5000);
      }
    };
    init();
    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [user, id, router]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#F7F5F2]"><Loader2 size={28} className="animate-spin text-blue-500" /></div>;
  }

  if (waitingForRelease) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F5F2] px-4 py-10">
        <motion.div className="w-full max-w-md rounded-3xl bg-white p-8 text-center ring-1 ring-[#ECE7DF]">
          <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-blue-50 text-[#4F6EF7]">
            <Clock3 size={34} />
            <span className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white ring-4 ring-white">
              <ShieldCheck size={14} />
            </span>
          </div>
          <h1 className="font-display text-2xl font-extrabold text-[#0F172A]">{endReason === 'timeout' ? 'Waktu ujian habis' : 'Ujian telah selesai'}</h1>
          <p className="mt-3 text-sm leading-6 text-[#475569]">
            {END_REASON_TEXT[endReason ?? ''] ?? 'Hasil kamu sedang ditahan dan akan tampil setelah admin merilisnya.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl bg-[#F7F5F2] px-4 py-3 text-xs font-semibold text-[#4F6EF7] ring-1 ring-[#ECE7DF]">
            <Loader2 size={15} className="animate-spin" />
            Menunggu rilis hasil dari admin
          </div>
          <p className="mt-4 text-xs text-gray-400">Halaman ini akan memperbarui hasil secara otomatis.</p>
        </motion.div>
      </div>
    );
  }

  if (!results) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F7F5F2] text-center">
        <p className="text-gray-500">Hasil tidak ditemukan</p>
        <Link href="/exam" className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white">Kembali</Link>
      </div>
    );
  }

  const predikatName = (results.predikat ?? 'Terbatas') as PredikatName;
  const predColors = PREDIKAT_COLORS[predikatName] ?? PREDIKAT_COLORS.Terbatas;
  const conclusions = results.conclusions;

  return (
    <div className="min-h-screen bg-[#F7F5F2] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/exam/history" className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40">
          <ArrowLeft size={15} /> Kembali
        </Link>

        <div className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#4F6EF7] to-[#38BDF8] p-6 text-white sm:p-8">
          <img src="/icons/topic-chemistry-flask.svg" alt="" className="pointer-events-none absolute right-6 top-6 hidden h-24 w-auto sm:block" />
          <p className="text-sm font-semibold text-white/80">Skor akhir</p>
          <p className="mt-1 font-display text-6xl font-black leading-none">{results.finalScore}</p>
          <div className="mt-5 inline-flex items-center gap-2 rounded bg-white px-4 py-2 text-[#0F172A]">
            <Award size={16} className="text-[#4F6EF7]" />
            <span className="text-sm font-bold">{results.predikat}</span>
            <span className="text-xs text-[#64748B]">peringkat {results.peringkat}</span>
          </div>
        </div>

        {/* ── Certificate Banner ── */}
        {results.certificateGenerated && (
          <motion.div
            className="mb-6 flex items-center gap-3 rounded-2xl bg-[#EDF1FE] p-4">
            <Award size={20} className="shrink-0 text-blue-600" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-blue-800">Sertifikat dalam proses</p>
              <p className="text-xs text-blue-600">Hasil ujian kamu sudah tercatat. Admin akan memverifikasi dan menerbitkan sertifikat.</p>
            </div>
          </motion.div>
        )}

        {/* ── Simpulan 1: Keseluruhan ── */}
        {conclusions?.overall && (
          <motion.div className={`mb-4 rounded-2xl bg-white p-6 ring-1 ${predColors.ring}`}>
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp size={18} className={predColors.text} />
              <h3 className="font-display text-base font-extrabold text-[#0F172A]">Keseluruhan</h3>
            </div>
            <div className="mb-3 flex items-center gap-3">
              <span className={`rounded-xl px-4 py-2 text-2xl font-black ${predColors.bg} ${predColors.text}`}>
                {conclusions.overall.score}%
              </span>
              <div>
                <p className={`text-base font-bold ${predColors.text}`}>{conclusions.overall.predikat}</p>
                <p className="text-xs text-[#64748B]">Peringkat {results.peringkat}</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#475569]">{conclusions.overall.description}</p>
          </motion.div>
        )}

        {/* ── Simpulan 2-4: Cognitive Domains ── */}
        <div className="mb-4 space-y-3">
          {(['knowing', 'applying', 'reasoning'] as const).map((domain, i) => {
            const data = conclusions?.[domain];
            if (!data) return null;
            const cfg = DOMAIN_CONFIG[domain];
            const Icon = cfg.icon;
            const levelBadge = getLevelBadge(data.level);

            return (
              <motion.div
                key={domain}
                className={`rounded-2xl bg-white p-6 ring-1 ${cfg.ring}`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${cfg.bg}`}>
                      <Icon size={16} className={cfg.color} />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-[#0F172A]">{cfg.label}</h3>
                      <p className="text-xs text-[#64748B]">{cfg.sublabel}</p>
                    </div>
                  </div>
                  <span className={`rounded px-2.5 py-0.5 text-xs font-bold ring-1 ${levelBadge.bg} ${levelBadge.color}`}>
                    {levelBadge.text}
                  </span>
                </div>

                {/* Score bar */}
                <div className="mb-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className={`text-2xl font-black ${getScoreColor(data.score)}`}>{data.score}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#F1EDE6]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${data.score}%` }}
                      transition={{ delay: 0.4 + i * 0.1, duration: 0.6 }}
                      className={`h-full rounded-full ${cfg.barColor}`}
                    />
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#475569]">{data.description}</p>
              </motion.div>
            );
          })}
        </div>

        {/* ── Jalur Stage ── */}
        <motion.div className="mb-4 rounded-2xl bg-white p-6 ring-1 ring-[#ECE7DF]">
          <div className="mb-4 flex items-center gap-2">
            <BarChart3 size={18} className="text-[#4F6EF7]" />
            <h3 className="font-display text-base font-extrabold text-[#0F172A]">Jalur stage</h3>
          </div>
          <div className="flex items-center gap-2">
            {results.stagePath.map((diff, i) => {
              const sr = results.stageResponses[i];
              return (
                <div key={i} className="flex items-center gap-2">
                  <div className="flex-1 rounded-xl bg-[#F7F5F2] p-3 text-center ring-1 ring-[#ECE7DF]">
                    <p className="text-xs font-semibold text-[#64748B]">Stage {i + 1}</p>
                    <p className={`text-xs font-bold ${DIFF_COLORS[diff]?.split(' ')[0] ?? 'text-[#475569]'}`}>
                      {DIFF_LABELS[diff] ?? diff}
                    </p>
                    {sr && (
                      <div className="mt-1 flex items-center justify-center gap-1">
                        <span className="text-sm font-black text-[#0F172A]">{sr.totalCorrect}/12</span>
                        {sr.passed
                          ? <CheckCircle2 size={12} className="text-emerald-500" />
                          : <XCircle size={12} className="text-amber-400" />
                        }
                      </div>
                    )}
                  </div>
                  {i < results.stagePath.length - 1 && (
                    <ChevronRight size={14} className="shrink-0 text-[#94A3B8]" />
                  )}
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* ── Kriteria Predikat ── */}
        <motion.div className="mb-4 rounded-2xl bg-white p-6 ring-1 ring-[#ECE7DF]">
          <div className="mb-4 flex items-center gap-2">
            <Award size={18} className="text-[#4F6EF7]" />
            <h3 className="font-display text-base font-extrabold text-[#0F172A]">Kriteria predikat</h3>
          </div>

          {/* Stage status summary */}
          <div className="mb-4 flex items-center gap-3">
            {results.stageResponses.map((sr, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#475569]">S{i + 1}:</span>
                {sr.passed
                  ? <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">Lulus</span>
                  : <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">Tidak Lulus</span>
                }
              </div>
            ))}
            <span className="text-xs text-[#64748B]">→</span>
            <span className={`rounded px-3 py-1 text-xs font-bold ring-1 ${predColors.bg} ${predColors.text} ${predColors.ring}`}>
              {results.predikat}
            </span>
          </div>

          {/* Criteria explanation */}
          <div className="rounded-xl bg-[#F7F5F2] p-4 ring-1 ring-[#ECE7DF]">
            <p className="mb-2 text-xs font-semibold text-[#475569]">Kriteria berdasarkan jalur kesulitan stage:</p>
            <div className="space-y-1.5 text-xs leading-relaxed text-[#475569]">
              <p><span className="font-bold text-blue-700">Istimewa:</span> Jalur Lebih Tinggi, lulus stage 3 (S2=tinggi, S3=tinggi✓)</p>
              <p><span className="font-bold text-blue-700">Unggul:</span> Jalur Lebih Tinggi, tidak lulus S3 (S2=tinggi, S3=tinggi✗) atau Jalur Medium Lebih Tinggi, lulus S3 (S2=tinggi, S3=medium✓)</p>
              <p><span className="font-bold text-amber-700">Madya:</span> Jalur Medium Lebih Tinggi, tidak lulus S3 (S2=tinggi, S3=medium✗) atau Jalur Medium Lebih Rendah, lulus S3 (S2=rendah, S3=medium✓)</p>
              <p><span className="font-bold text-orange-700">Semenjana:</span> Jalur Medium Lebih Rendah, tidak lulus S3 (S2=rendah, S3=medium✗) atau Jalur Lebih Rendah, lulus S3 (S2=rendah, S3=rendah✓)</p>
              <p><span className="font-bold text-rose-700">Terbatas:</span> Jalur Lebih Rendah, tidak lulus stage 3 (S2=rendah, S3=rendah✗)</p>
            </div>
            <p className="mt-2 text-xs text-[#64748B]">Lulus = minimal 8 dari 12 soal benar (≥60%) per stage</p>
          </div>
        </motion.div>

        {/* ── Detail Per Stage ── */}
        <motion.div className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-[#ECE7DF]">
          <h3 className="mb-3 font-display text-base font-extrabold text-[#0F172A]">Detail per stage</h3>
          <div className="space-y-2">
            {results.stageResponses.map((sr, i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl bg-[#F7F5F2] px-4 py-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold text-blue-600">{sr.stageNumber}</span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${DIFF_COLORS[sr.stageDifficulty] ?? 'bg-[#F1EDE6] text-[#475569]'}`}>
                      {DIFF_LABELS[sr.stageDifficulty] ?? sr.stageDifficulty}
                    </span>
                    <span className="text-xs text-[#64748B]">K:{sr.knowingCorrect} A:{sr.applyingCorrect} R:{sr.reasoningCorrect}</span>
                  </div>
                </div>
                <span className="text-sm font-bold text-[#0F172A]">{sr.totalCorrect}/12</span>
                {sr.passed
                  ? <CheckCircle2 size={16} className="text-emerald-500" />
                  : <XCircle size={16} className="text-amber-400" />
                }
              </div>
            ))}
          </div>
        </motion.div>

        {/* CTA */}
        <div className="flex justify-center">
          <Link href="/exam" className="rounded-2xl bg-[#4F6EF7] px-8 py-3.5 text-sm font-bold text-white transition hover:bg-[#3D5BE0]">
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ExamResultsPage;
