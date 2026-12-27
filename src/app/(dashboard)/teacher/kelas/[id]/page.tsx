'use client';

import { FC, useEffect, useState, useCallback } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Users, ClipboardList, Copy, Check, BookOpen, ClipboardCheck,
  MessageCircle, Download, Archive, ArchiveRestore, Loader2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { useToast } from '@/hooks/useToast';
import { downloadAuthedFile } from '@/lib/download';
import { StudentsTab } from '@/components/teacher/class/StudentsTab';
import { MaterialsTab } from '@/components/teacher/class/MaterialsTab';
import { ExamsTab } from '@/components/teacher/class/ExamsTab';
import { AssignmentsTab } from '@/components/teacher/class/AssignmentsTab';
import { ChatTab } from '@/components/teacher/class/ChatTab';
import type { ClassDetail, ExamItem, Student, Tab } from '@/components/teacher/class/shared';

const TeacherClassDetailPage: FC = () => {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { addToast } = useToast();

  const [cls, setCls] = useState<ClassDetail | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<Tab>('siswa');
  const [exporting, setExporting] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const authToken = useCallback(async () => {
    if (!user) throw new Error('Not authenticated');
    return await user.getIdToken();
  }, [user]);

  // Fetch class data
  const fetchData = useCallback(async () => {
    {
      try {
        const t = await authToken();
        const res = await fetch(`/api/teacher/classes/${id}`, { headers: { Authorization: `Bearer ${t}` } });
        if (!res.ok) { setLoading(false); return; }
        const data = await res.json();
        setCls(data.class);
        setStudents(data.students || []);
        setExams(data.exams || []);
      } finally {
        setLoading(false);
      }
    }
  }, [id, authToken]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useLivePoll(fetchData);

  const copyCode = () => {
    if (!cls) return;
    navigator.clipboard.writeText(cls.joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadAuthedFile(`/api/teacher/classes/${id}/export`, await authToken(), 'nilai-kelas.csv');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Gagal mengekspor nilai');
    } finally {
      setExporting(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!cls) return;
    const next = cls.status === 'archived' ? 'active' : 'archived';
    if (next === 'archived' && !confirm(
      'Arsipkan kelas ini? Siswa tidak akan melihatnya lagi dan tidak bisa bergabung, mengumpulkan tugas, atau memulai ujian. Kamu bisa mengaktifkannya kembali kapan saja.',
    )) return;

    setArchiving(true);
    try {
      const t = await authToken();
      const res = await fetch(`/api/teacher/classes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Gagal mengubah status kelas');
      setCls(c => (c ? { ...c, status: next } : c));
      addToast('success', next === 'archived' ? 'Kelas diarsipkan' : 'Kelas diaktifkan kembali');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Gagal mengubah status kelas');
    } finally {
      setArchiving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" />
      </div>
    );
  }

  if (!cls) {
    return <div className="p-8 text-center text-[#94A3B8]">Kelas tidak ditemukan</div>;
  }

  const archived = cls.status === 'archived';

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'siswa', label: 'Siswa', icon: <Users size={15} />, count: students.length },
    { key: 'materi', label: 'Materi', icon: <BookOpen size={15} /> },
    { key: 'ujian', label: 'Ujian', icon: <ClipboardList size={15} />, count: exams.length },
    { key: 'tugas', label: 'Tugas', icon: <ClipboardCheck size={15} /> },
    { key: 'chat', label: 'Chat', icon: <MessageCircle size={15} /> },
  ];

  const headerButton = 'inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40 disabled:opacity-60';

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-4xl pb-24 pt-2 sm:pt-6">
        <button onClick={() => router.push('/teacher/kelas')} className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40">
          <ArrowLeft size={15} /> Semua kelas
        </button>

        <header className="mb-6 rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF] sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm text-[#64748B]">
                {cls.subject}
                {archived && <span className="rounded bg-[#F1EDE6] px-2.5 py-0.5 text-xs font-bold text-[#475569]">Diarsipkan</span>}
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">{cls.name}</h1>
              <p className="mt-1 text-sm text-[#475569]">{students.length} siswa, {exams.length} ujian</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={handleExport} disabled={exporting} className={headerButton}>
                  {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} className="text-[#4F6EF7]" />}
                  Unduh nilai (CSV)
                </button>
                <button onClick={handleToggleArchive} disabled={archiving} className={headerButton}>
                  {archiving ? <Loader2 size={14} className="animate-spin" /> : archived ? <ArchiveRestore size={14} className="text-[#4F6EF7]" /> : <Archive size={14} className="text-[#64748B]" />}
                  {archived ? 'Aktifkan lagi' : 'Arsipkan kelas'}
                </button>
              </div>
            </div>
            <div className="shrink-0 rounded-2xl bg-[#ECFBF2] p-4 sm:min-w-[200px]">
              <p className="text-sm font-semibold text-[#00873A]">Kode bergabung</p>
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="font-display text-2xl font-black tracking-wider text-[#0F172A]">{cls.joinCode}</p>
                <button onClick={copyCode} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#00873A] transition hover:bg-white/70">
                  {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-[#475569]">Bagikan ke siswa untuk masuk kelas.</p>
            </div>
          </div>
        </header>

        <div role="tablist" aria-label="Isi kelas" className="no-scrollbar mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1.5 ring-1 ring-[#ECE7DF]">
          {tabs.map(t => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                tab === t.key
                  ? 'bg-[#4F6EF7] text-white'
                  : 'text-[#475569] hover:bg-[#F7F5F2] hover:text-[#0F172A]'
              }`}
            >
              {t.icon}
              {t.label}
              {typeof t.count === 'number' && (
                <span className={`rounded px-2 py-0.5 text-xs font-bold ${
                  tab === t.key ? 'bg-white/25 text-white' : 'bg-[#F1EDE6] text-[#475569]'
                }`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Tab Content ─────────────────────────────────────────────────── */}
        <AnimatePresence mode="wait">
          {tab === 'siswa' && (
            <StudentsTab key="siswa" classId={id} joinCode={cls.joinCode} students={students} setStudents={setStudents} authToken={authToken} />
          )}
          {tab === 'materi' && (
            <MaterialsTab key="materi" classId={id} cls={cls} setCls={setCls} authToken={authToken} />
          )}
          {tab === 'ujian' && (
            <ExamsTab key="ujian" classId={id} exams={exams} setExams={setExams} authToken={authToken} />
          )}
          {tab === 'tugas' && (
            <AssignmentsTab key="tugas" classId={id} authToken={authToken} />
          )}
          {tab === 'chat' && (
            <ChatTab key="chat" classId={id} />
          )}
        </AnimatePresence>
      </div>
    </RoleGuard>
  );
};

export default TeacherClassDetailPage;
