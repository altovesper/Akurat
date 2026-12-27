'use client';

import { FC, useEffect, useState, useCallback, useRef } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Users, Trophy, Clock, CheckCircle2,
  ChevronDown, ChevronUp, AlertCircle, StickyNote, Save, Download, Loader2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { ItemAnalysisTable } from '@/components/teacher/ItemAnalysisTable';
import { downloadAuthedFile } from '@/lib/download';
import { useToast } from '@/hooks/useToast';
import type { ItemStat } from '@/lib/item-analysis';
import { ComprehensionCategory, MSATDomainResponse } from '@/types/firestore';

// ── Inline MSAT constants (formerly in msat-engine.ts) ──
const COMPREHENSION_LABELS: Record<ComprehensionCategory, string> = {
  paham_konsep: 'Paham Konsep',
  paham_sebagian: 'Paham Sebagian',
  tidak_paham: 'Tidak Paham',
  miskonsepsi: 'Miskonsepsi',
  hasil_nebak: 'Hasil Nebak',
};

const COMPREHENSION_COLORS: Record<ComprehensionCategory, { bg: string; text: string; border: string }> = {
  paham_konsep: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  paham_sebagian: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  tidak_paham: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  miskonsepsi: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  hasil_nebak: { bg: 'bg-gray-50', text: 'text-gray-600', border: 'border-gray-200' },
};

// ── Types ──────────────────────────────────────────────────────────
interface StudentSession {
  id: string;
  studentId: string;
  studentName: string;
  status: string;
  numericScore: number | null;
  domainResponses: MSATDomainResponse[];
  anomalyFlags: string[];
  completedAt: string | null;
  startedAt: string | null;
  examType?: string;
  customAnswers?: Array<{ questionId: string; selectedAnswer: string; isCorrect: boolean }>;
  attemptNumber?: number;
  totalAttempts?: number;
}

interface RecapData {
  schedule: { id: string; title: string; module: string; domainIds: string[]; examToken: string; durationMinutes: number; examType?: string; maxAttempts?: number };
  sessions: StudentSession[];
  items?: ItemStat[];
  respondents?: number;
  stats: { total: number; totalSessions: number; completed: number; inProgress: number; avgScore: number | null };
}

type Notes = Record<string, Record<string, string>>; // sessionId → domainId → text

// ── Helpers ────────────────────────────────────────────────────────
const cleanDomainName = (name: string) =>
  name.replace(/^TP\s*\d+\s*[-–—]\s*/i, '').trim();

const ANOMALY_INFO: Record<string, { label: string; desc: string; color: string }> = {
  TOO_FAST_MULTIPLE: {
    label: 'Jawaban Terlalu Cepat',
    desc: 'Banyak soal dijawab dalam waktu di bawah 3 detik. Kemungkinan tidak sempat membaca soal dengan tuntas.',
    color: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  ALL_FAST_CORRECT: {
    label: 'Cepat & Benar Semua',
    desc: 'Seluruh jawaban benar dengan durasi sangat singkat. Pertimbangkan verifikasi langsung dengan siswa.',
    color: 'text-blue-700 bg-blue-50 border-blue-200',
  },
  SUDDEN_DROP: {
    label: 'Performa Turun Tiba-tiba',
    desc: 'Terjadi kesalahan beruntun di tengah sesi ujian. Kemungkinan kehilangan fokus atau konsentrasi.',
    color: 'text-rose-700 bg-rose-50 border-rose-200',
  },
};

const TIER_PATH_LABELS: Record<string, string> = {
  anchor: 'Sedang', mudah: 'Mudah', sukar: 'Sukar',
  sangat_mudah: 'Sangat Mudah', sedang_a: 'Sedang', sedang_b: 'Sedang', sangat_sukar: 'Sangat Sukar',
};

const getDomainRecommendation = (cat: ComprehensionCategory, rawDomainName: string): string => {
  const topic = cleanDomainName(rawDomainName) || rawDomainName;
  switch (cat) {
    case 'paham_konsep':
      return `Siswa menguasai ${topic} dengan baik. Bisa diberikan soal pengayaan atau tantangan tingkat lanjut.`;
    case 'paham_sebagian':
      return `Perlu review bagian ${topic} yang belum tuntas. Fokus pada konsep yang masih ragu-ragu sebelum lanjut.`;
    case 'tidak_paham':
      return `Perlu remedial pada topik ${topic}. Mulai dari konsep dasar sebelum melanjutkan ke materi berikutnya.`;
    case 'miskonsepsi':
      return `Ada miskonsepsi pada ${topic}. Hindari pendekatan hafalan — perlu diskusi langsung untuk meluruskan pemahaman.`;
    case 'hasil_nebak':
      return `Jawaban pada ${topic} tidak konsisten dan terindikasi tebakan. Perlu re-tes atau wawancara singkat untuk validasi.`;
    default: return '';
  }
};

const SCORE_COLOR = (score: number | null) => {
  if (score === null) return 'text-gray-400';
  if (score >= 96) return 'text-emerald-600';
  if (score >= 60) return 'text-amber-600';
  return 'text-rose-600';
};

const NOTES_KEY = (scheduleId: string) => `recap_notes_${scheduleId}`;

// ── Sub-components ─────────────────────────────────────────────────
const DomainCard: FC<{
  dr: MSATDomainResponse;
  index: number;
  sessionId: string;
  scheduleId: string;
  notes: Notes;
  onSaveNote: (sessionId: string, domainId: string, text: string) => void;
}> = ({ dr, index, sessionId, notes, onSaveNote }) => {
  const cat = dr.comprehensionCategory as ComprehensionCategory;
  const colors = COMPREHENSION_COLORS[cat];
  const cleanName = cleanDomainName(dr.domainName);
  const recommendation = getDomainRecommendation(cat, dr.domainName);
  const currentNote = notes[sessionId]?.[dr.domainId] ?? '';
  const [draftNote, setDraftNote] = useState(currentNote);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraftNote(notes[sessionId]?.[dr.domainId] ?? '');
  }, [notes, sessionId, dr.domainId]);

  const handleSave = () => {
    onSaveNote(sessionId, dr.domainId, draftNote);
    setEditing(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const pattern = dr.pattern || '???';

  return (
    <div className={`rounded-2xl border p-4 ${colors.border} bg-white`}>
      {/* Header */}
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[#94A3B8]">TP {index + 1}</p>
          <p className="font-semibold text-[#0F172A] text-sm leading-snug">{cleanName || dr.domainName}</p>
        </div>
        <span className={`shrink-0 rounded px-2.5 py-1 text-xs font-bold border ${colors.bg} ${colors.text} ${colors.border}`}>
          {COMPREHENSION_LABELS[cat]}
        </span>
      </div>

      {/* Answer pattern */}
      <div className="mb-3 flex items-center gap-1.5 flex-wrap">
        {['Soal 1', 'Soal 2', 'Soal 3'].map((label, j) => {
          const char = pattern[j] ?? '?';
          const isCorrect = char === 'B';
          return (
            <div key={j} className="flex items-center gap-1">
              <div className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold ${isCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                {isCorrect ? '✓' : '✗'}
              </div>
            </div>
          );
        })}
        <span className={`ml-1 rounded-md px-2 py-0.5 text-xs font-semibold ${dr.cri === 'yakin' ? 'bg-blue-50 text-blue-600' : 'bg-[#F1EDE6] text-[#64748B]'}`}>
          {dr.cri === 'yakin' ? 'Yakin' : 'Tidak Yakin'}
        </span>
        <span className="ml-auto text-sm font-bold text-[#334155]">{dr.domainScore ?? '—'}<span className="text-xs font-normal text-[#94A3B8]">/100</span></span>
      </div>

      {/* Tier detail */}
      <div className="mb-3 space-y-1 rounded-xl bg-[#F7F5F2] px-3 py-2">
        {[
          { label: 'Soal 1', tier: dr.tier1, path: 'anchor' },
          { label: 'Soal 2', tier: dr.tier2, path: dr.tier2?.path },
          { label: 'Soal 3', tier: dr.tier3, path: dr.tier3?.path },
        ].map(({ label, tier, path }) => (
          <div key={label} className="flex items-center justify-between text-xs">
            <span className="text-[#64748B]">{label} <span className="text-[#94A3B8]">({TIER_PATH_LABELS[path as string] ?? path})</span></span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="text-[#475569]">{tier?.selectedAnswer ?? '—'}</span>
              <span className={tier?.isCorrect ? 'text-emerald-500' : 'text-rose-500'}>
                {tier?.isCorrect ? '✓' : '✗'}
              </span>
            </span>
          </div>
        ))}
      </div>

      {/* Recommendation */}
      <div className={`mb-3 rounded-xl px-3 py-2.5 text-xs leading-relaxed ${colors.bg} ${colors.text}`}>
        {recommendation}
      </div>

      {/* Note */}
      <div>
        {!editing ? (
          <button
            onClick={() => { setEditing(true); setTimeout(() => textareaRef.current?.focus(), 50); }}
            className="flex w-full items-center gap-1.5 rounded-xl border border-dashed border-[#E5E0D8] px-3 py-2 text-xs text-[#94A3B8] transition-colors hover:border-primary/30 hover:text-primary"
          >
            <StickyNote size={12} />
            {currentNote ? <span className="truncate text-left text-[#475569]">{currentNote}</span> : 'Tambahkan catatan guru...'}
          </button>
        ) : (
          <div className="space-y-1.5">
            <textarea
              ref={textareaRef}
              value={draftNote}
              onChange={e => setDraftNote(e.target.value)}
              placeholder="Catatan untuk kompetensi ini..."
              rows={3}
              className="w-full resize-none rounded-xl border border-primary/30 bg-primary/5/50 px-3 py-2 text-xs text-[#334155] outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20 placeholder:text-[#94A3B8]"
            />
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary/90"
              >
                <Save size={11} /> {saved ? 'Tersimpan!' : 'Simpan'}
              </button>
              <button
                onClick={() => { setDraftNote(currentNote); setEditing(false); }}
                className="rounded-lg px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#475569]"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Main Page ──────────────────────────────────────────────────────
const RecapPage: FC = () => {
  const { scheduleId } = useParams<{ scheduleId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { addToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [data, setData] = useState<RecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notes, setNotes] = useState<Notes>({});

  const fetchRecap = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/teacher/recap/${scheduleId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const json = await res.json();
      setData(json);
    } catch { /* leave data null — UI shows empty state */ } finally {
      setLoading(false);
    }
  }, [user, scheduleId]);

  useEffect(() => { fetchRecap(); }, [fetchRecap]);
  useLivePoll(fetchRecap, 8000);

  // Load notes from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTES_KEY(scheduleId));
      if (raw) setNotes(JSON.parse(raw));
    } catch { /* ignore */ }
  }, [scheduleId]);

  const handleSaveNote = useCallback((sessionId: string, domainId: string, text: string) => {
    setNotes(prev => {
      const next = { ...prev, [sessionId]: { ...prev[sessionId], [domainId]: text } };
      localStorage.setItem(NOTES_KEY(scheduleId), JSON.stringify(next));
      return next;
    });
  }, [scheduleId]);

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      await downloadAuthedFile(`/api/teacher/recap/${scheduleId}?format=csv`, await user.getIdToken(), 'rekap-ujian.csv');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Gagal mengekspor rekap');
    } finally {
      setExporting(false);
    }
  };

  if (loading) return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary/60 border-t-transparent" />
    </div>
  );

  if (!data) return <div className="p-8 text-center text-[#94A3B8]">Data tidak ditemukan.</div>;

  const { schedule, sessions, stats } = data;
  const completedSessions = sessions.filter(s => s.status === 'completed');
  const isCustomOrManual = schedule.examType === 'custom' || schedule.examType === 'manual';
  const maxScore = isCustomOrManual ? 100 : 120;

  // Build domain name map from actual session data
  const domainNameMap: Record<string, string> = {};
  sessions.forEach(s => s.domainResponses?.forEach(dr => {
    if (dr.domainId && dr.domainName) domainNameMap[dr.domainId] = dr.domainName;
  }));

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-5xl pb-24 pt-2 sm:pt-6">

        <button
          onClick={() => router.push('/teacher/ujian')}
          className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40"
        >
          <ArrowLeft size={15} /> Semua ujian
        </button>
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm text-[#64748B]">Hasil ujian</p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">{schedule.title}</h1>
            <p className="mt-1 text-sm text-[#475569]">{stats.completed} dari {stats.total} siswa sudah selesai mengerjakan.</p>
          </div>
          <button
            onClick={handleExport}
            disabled={exporting || sessions.length === 0}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40 disabled:opacity-50"
          >
            {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} className="text-[#4F6EF7]" />}
            Unduh nilai (CSV)
          </button>
        </div>

        <section aria-label="Ringkasan hasil" className="mb-8 grid grid-cols-2 gap-2 rounded-3xl bg-white p-3 ring-1 ring-[#ECE7DF] lg:grid-cols-4">
          {[
            { label: 'Peserta', value: `${stats.total}`, icon: Users, tile: 'bg-[#EDF1FE]', color: 'text-[#4F6EF7]' },
            { label: 'Sudah selesai', value: `${stats.completed}`, icon: CheckCircle2, tile: 'bg-[#ECFBF2]', color: 'text-[#00A344]' },
            { label: 'Total percobaan', value: `${stats.totalSessions ?? stats.completed}`, icon: Clock, tile: 'bg-[#FFF7E6]', color: 'text-[#D97706]' },
            { label: `Rata-rata skor terbaik${stats.avgScore !== null ? ` (dari ${maxScore})` : ''}`, value: stats.avgScore !== null ? `${stats.avgScore}` : 'Belum ada', icon: Trophy, tile: 'bg-[#E8F7FE]', color: 'text-[#0EA5E9]' },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className={`flex items-center gap-3 rounded-2xl p-3.5 ${card.tile}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80"><Icon size={18} className={card.color} /></span>
                <span className="min-w-0">
                  <span className="block font-display text-xl font-extrabold tabular-nums leading-tight text-[#0F172A]">{card.value}</span>
                  <span className="block text-xs leading-snug text-[#475569]">{card.label}</span>
                </span>
              </div>
            );
          })}
        </section>

        {/* ── Item analysis ── */}
        <div className="mb-8 overflow-hidden rounded-3xl bg-white ring-1 ring-[#ECE7DF]">
          <div className="border-b border-[#F1EDE6] px-6 py-4">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Analisis soal</h2>
            <p className="mt-0.5 text-sm text-[#64748B]">Seberapa sulit tiap soal, sebaran jawaban siswa, dan daya bedanya.</p>
          </div>
          <ItemAnalysisTable items={data.items ?? []} respondents={data.respondents ?? 0} />
        </div>

        {/* ── Student list ── */}
        <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-[#ECE7DF]">
          <div className="border-b border-[#F1EDE6] px-6 py-4">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Hasil per siswa</h2>
            <p className="mt-0.5 text-sm text-[#64748B]">Klik nama siswa untuk melihat rincian kompetensi dan menambah catatan.</p>
          </div>

          {sessions.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#94A3B8]">Belum ada siswa yang mengerjakan ujian ini.</div>
          ) : (
            <div className="divide-y divide-[#F1EDE6]">
              {sessions.map((session, idx) => {
                const isExpanded = expanded === session.id;
                const hasAnomaly = session.anomalyFlags?.length > 0;

                return (
                  <div key={session.id}>
                    <button
                      onClick={() => setExpanded(isExpanded ? null : session.id)}
                      className="flex w-full items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-[#F7F5F2]/70"
                    >
                      {/* Rank */}
                      <span className="hidden w-6 shrink-0 text-center text-sm font-bold text-[#94A3B8] sm:block">{idx + 1}</span>

                      {/* Name & meta */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[#0F172A]">{session.studentName}</span>
                          {hasAnomaly && (
                            <span className="flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                              <AlertCircle size={12} /> Perlu dicek
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          {session.completedAt
                            ? `Selesai ${new Date(session.completedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                            : 'Belum selesai'}
                        </p>
                      </div>

                      {/* Domain chips */}
                      {session.domainResponses?.length > 0 && (
                        <div className="hidden gap-1 sm:flex">
                          {session.domainResponses.map((dr, i) => {
                            const cat = dr.comprehensionCategory as ComprehensionCategory;
                            const c = COMPREHENSION_COLORS[cat];
                            return (
                              <div
                                key={i}
                                className={`flex h-6 w-6 items-center justify-center rounded-lg border text-xs font-bold ${c.bg} ${c.text} ${c.border}`}
                                title={`${cleanDomainName(dr.domainName)}: ${COMPREHENSION_LABELS[cat]}`}
                              >
                                {i + 1}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Attempt badge + Score */}
                      <div className="shrink-0 text-right">
                        {(session.totalAttempts ?? 1) > 1 && (
                          <p className="mb-0.5 text-xs text-[#94A3B8]">Percobaan {session.attemptNumber}/{session.totalAttempts}</p>
                        )}
                        {session.status === 'completed' || session.status === 'flagged' ? (
                          <span className={`text-2xl font-black ${SCORE_COLOR(session.numericScore)}`}>
                            {session.numericScore ?? '—'}
                            <span className="text-xs font-normal text-[#94A3B8]">/{maxScore}</span>
                          </span>
                        ) : (
                          <span className="rounded bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-600">Berlangsung</span>
                        )}
                      </div>

                      <span className="shrink-0 text-gray-300">
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </span>
                    </button>

                    {/* ── Expanded detail ── */}
                    <AnimatePresence>
                      {isExpanded && (session.domainResponses?.length > 0 || (session.customAnswers?.length ?? 0) > 0) && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <div className="border-t border-[#F1EDE6] bg-gray-50/60 px-6 py-5">
                            {/* Custom / Manual answers */}
                            {(session.examType === 'custom' || session.examType === 'manual') && (session.customAnswers?.length ?? 0) > 0 && (
                              <div className="mb-5">
                                <p className="mb-2 text-xs font-bold text-[#94A3B8]">Jawaban per soal</p>
                                <div className="flex flex-wrap gap-2">
                                  {session.customAnswers!.map((ans, ai) => (
                                    <div key={ai}
                                      className={`flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold ${ans.isCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}
                                      title={`Soal ${ai + 1}: ${ans.isCorrect ? 'Benar' : 'Salah'}, Jawab: ${ans.selectedAnswer}`}>
                                      {ai + 1}
                                    </div>
                                  ))}
                                </div>
                                <div className="mt-2 flex gap-4 text-xs">
                                  <span className="font-semibold text-emerald-600">{session.customAnswers!.filter(a => a.isCorrect).length} benar</span>
                                  <span className="font-semibold text-rose-500">{session.customAnswers!.filter(a => !a.isCorrect).length} salah</span>
                                  <span className="text-[#94A3B8]">dari {session.customAnswers!.length} soal</span>
                                </div>
                              </div>
                            )}

                            {/* Anomaly section */}
                            {hasAnomaly && (
                              <div className="mb-5 space-y-2">
                                <p className="text-xs font-bold text-[#94A3B8] mb-2">Catatan integritas</p>
                                {session.anomalyFlags.map(flag => {
                                  const info = ANOMALY_INFO[flag] ?? { label: flag, desc: '', color: 'text-gray-600 bg-gray-50 border-gray-200' };
                                  return (
                                    <div key={flag} className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${info.color}`}>
                                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                                      <div>
                                        <p className="font-semibold">{info.label}</p>
                                        {info.desc && <p className="mt-0.5 text-xs opacity-80">{info.desc}</p>}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Domain cards */}
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              {session.domainResponses.map((dr, i) => (
                                <DomainCard
                                  key={dr.domainId}
                                  dr={dr}
                                  index={i}
                                  sessionId={session.id}
                                  scheduleId={scheduleId}
                                  notes={notes}
                                  onSaveNote={handleSaveNote}
                                />
                              ))}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Class distribution ── */}
        {completedSessions.length > 0 && (
          <div className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-[#ECE7DF]">
            <h3 className="mb-1 font-semibold text-[#0F172A]">Distribusi Pemahaman Kelas</h3>
            <p className="mb-5 text-xs text-[#94A3B8]">Gambaran pemahaman seluruh siswa per kompetensi yang diujikan</p>

            <div className="space-y-5">
              {schedule.domainIds.map((domainId, idx) => {
                const counts: Record<string, number> = {};
                completedSessions.forEach(s => {
                  const dr = s.domainResponses?.find(r => r.domainId === domainId);
                  if (dr?.comprehensionCategory) {
                    counts[dr.comprehensionCategory] = (counts[dr.comprehensionCategory] || 0) + 1;
                  }
                });
                const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
                const displayName = cleanDomainName(domainNameMap[domainId] || domainId);
                const cats: ComprehensionCategory[] = ['paham_konsep', 'paham_sebagian', 'tidak_paham', 'miskonsepsi', 'hasil_nebak'];

                return (
                  <div key={domainId}>
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-[#F1EDE6] px-2 py-0.5 text-xs font-bold text-[#64748B]">TP {idx + 1}</span>
                        <span className="text-sm font-medium text-[#334155]">{displayName || domainId}</span>
                      </div>
                      <span className="text-xs text-[#94A3B8]">{total} siswa</span>
                    </div>
                    <div className="flex h-5 w-full overflow-hidden rounded-full bg-[#F1EDE6]">
                      {cats.map(cat => {
                        const pct = ((counts[cat] || 0) / total) * 100;
                        if (pct === 0) return null;
                        const c = COMPREHENSION_COLORS[cat];
                        return (
                          <div
                            key={cat}
                            className={`${c.bg} flex items-center justify-center text-xs font-bold ${c.text} transition-all`}
                            style={{ width: `${pct}%` }}
                            title={`${COMPREHENSION_LABELS[cat]}: ${counts[cat]}`}
                          >
                            {pct > 10 ? `${Math.round(pct)}%` : ''}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                      {cats.map(cat => {
                        if (!counts[cat]) return null;
                        const c = COMPREHENSION_COLORS[cat];
                        return (
                          <span key={cat} className={`text-xs font-medium ${c.text}`}>
                            {COMPREHENSION_LABELS[cat]}, {counts[cat]}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </RoleGuard>
  );
};

export default RecapPage;
