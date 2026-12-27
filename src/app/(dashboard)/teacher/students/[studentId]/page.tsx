'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import { useParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  doc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  updateDoc,
} from '@/lib/client-firestore';
import { db } from '@/lib/firebase';
import { UserProfile, ExamSession } from '@/types/firestore';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { BookOpen, Target, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

const StudentDetail: FC = () => {
  const { profile } = useAuth();
  const params = useParams();
  const studentId = params.studentId as string;
  const [student, setStudent] = useState<UserProfile | null>(null);
  const [exams, setExams] = useState<ExamSession[]>([]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);

  const notesLoaded = useRef(false);

  const profileUid = profile?.uid;
  const fetchStudent = useCallback(async () => {
    if (!profileUid || !studentId) return;
    {
      try {
        const snap = await getDoc(doc(db, 'users', studentId));
        if (snap.exists()) {
          setStudent(snap.data() as UserProfile);
          if (!notesLoaded.current) {
            notesLoaded.current = true;
            setNotes((snap.data() as Record<string, string>).teacherNotes || '');
          }
        }
        const examSnap = await getDocs(
          query(collection(db, 'exam_sessions'), where('studentId', '==', studentId))
        );
        setExams(examSnap.docs.map((d) => d.data() as ExamSession));
      } catch { /* leave empty on error */ } finally {
        setLoading(false);
      }
    }
  }, [profileUid, studentId]);

  useEffect(() => { fetchStudent(); }, [fetchStudent]);
  useLivePoll(fetchStudent);

  const [noteState, setNoteState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const handleSaveNotes = async (value: string) => {
    if (value === notes) return;
    setNotes(value);
    setNoteState('saving');
    try {
      await updateDoc(doc(db, 'users', studentId), { teacherNotes: value });
      setNoteState('saved');
    } catch {
      setNoteState('error');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!student) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="font-display text-lg font-extrabold text-[#0F172A]">Siswa tidak ditemukan</p>
        <p className="mt-1 text-sm text-[#64748B]">Akunnya mungkin sudah dihapus.</p>
        <Link href="/teacher/students" className="mt-4 inline-flex rounded-xl bg-[#4F6EF7] px-4 py-2.5 text-sm font-bold text-white">Kembali ke daftar siswa</Link>
      </div>
    );
  }

  const STATUS_TEXT: Record<string, string> = { completed: 'Selesai', in_progress: 'Sedang dikerjakan', timed_out: 'Waktu habis', abandoned: 'Ditinggalkan' };
  const stats = [
    { icon: BookOpen, label: 'Materi diselesaikan', value: student.stats.totalLessons, tile: 'bg-[#E8F7FE]', color: 'text-[#0EA5E9]' },
    { icon: Target, label: 'Latihan diselesaikan', value: student.stats.totalQuizzes, tile: 'bg-[#ECFBF2]', color: 'text-[#00A344]' },
    { icon: BookOpen, label: 'Ujian dikerjakan', value: exams.length, tile: 'bg-[#FFF7E6]', color: 'text-[#D97706]' },
  ];

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-4xl pb-24 pt-2 sm:pt-6">
        <Link
          href="/teacher/students"
          className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40"
        >
          <ArrowLeft size={15} /> Semua siswa
        </Link>

        <header className="mb-6 flex items-center gap-4 rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF] sm:p-6">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#EDF1FE] font-display text-2xl font-black text-[#4F6EF7]">
            {student.displayName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-extrabold text-[#0F172A]">{student.displayName}</h1>
            <p className="truncate text-sm text-[#475569]">{student.email}</p>
            {student.profile.school && (
              <p className="mt-0.5 text-sm text-[#64748B]">{student.profile.school}, kelas {student.profile.grade}</p>
            )}
          </div>
        </header>

        <section aria-label="Ringkasan belajar" className="mb-6 grid grid-cols-1 gap-2 rounded-3xl bg-white p-3 ring-1 ring-[#ECE7DF] sm:grid-cols-3">
          {stats.map((st) => {
            const Icon = st.icon;
            return (
              <div key={st.label} className={`flex items-center gap-3 rounded-2xl p-3.5 ${st.tile}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80"><Icon size={18} className={st.color} /></span>
                <span>
                  <span className="block font-display text-xl font-extrabold tabular-nums leading-tight text-[#0F172A]">{st.value}</span>
                  <span className="block text-xs text-[#475569]">{st.label}</span>
                </span>
              </div>
            );
          })}
        </section>

        <section className="rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF] sm:p-6">
          <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Riwayat ujian</h2>
          {exams.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-[#F7F5F2] px-4 py-6 text-center text-sm text-[#64748B]">Siswa ini belum mengerjakan ujian.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {exams.map((exam, i) => (
                <li key={i} className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F5F2] px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A]">Ujian ke-{i + 1}</p>
                    <p className="truncate text-sm text-[#64748B]">
                      {STATUS_TEXT[exam.status] ?? exam.status}, kemampuan (theta) {exam.theta.toFixed(1)}
                    </p>
                  </div>
                  {exam.result && (
                    <span className="shrink-0 rounded bg-[#EDF1FE] px-3 py-1 text-sm font-bold text-[#4F6EF7]">
                      {Math.round(exam.result.accuracy * 100)}% benar
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {exams.length > 0 && (
          <section className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF] sm:p-6">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Perkembangan kemampuan</h2>
            <p className="mt-0.5 text-sm text-[#64748B]">Nilai theta tiap ujian. Makin tinggi batangnya, makin baik kemampuannya.</p>
            <div className="mt-4 flex h-40 items-end gap-2">
              {exams.map((exam, i) => {
                const normalized = Math.min(100, Math.max(6, ((exam.theta + 3) / 6) * 100));
                return (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-xs font-semibold text-[#475569]">{exam.theta.toFixed(1)}</span>
                    <div className="w-full max-w-12 rounded-lg bg-[#4F6EF7]" style={{ height: `${normalized}%` }} />
                    <span className="text-xs text-[#94A3B8]">Ke-{i + 1}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF] sm:p-6">
          <label htmlFor="teacher-notes" className="font-display text-lg font-extrabold text-[#0F172A]">Catatan guru</label>
          <p className="mt-0.5 text-sm text-[#64748B]">Hanya guru dan admin yang bisa membaca catatan ini.</p>
          <textarea
            id="teacher-notes"
            placeholder="Contoh: perlu latihan tambahan di stoikiometri"
            defaultValue={notes}
            onBlur={(e) => handleSaveNotes(e.target.value)}
            onChange={() => noteState !== 'idle' && setNoteState('idle')}
            rows={4}
            className="mt-3 w-full rounded-2xl bg-[#F7F5F2] px-4 py-3 text-sm text-[#0F172A] outline-none ring-1 ring-transparent transition focus:bg-white focus:ring-[#4F6EF7]/40"
          />
          <p className={`mt-2 text-sm ${noteState === 'error' ? 'text-rose-600' : noteState === 'saved' ? 'text-[#00873A]' : 'text-[#64748B]'}`} aria-live="polite">
            {noteState === 'saving' ? 'Menyimpan...' : noteState === 'saved' ? 'Catatan tersimpan.' : noteState === 'error' ? 'Gagal menyimpan. Coba klik di luar kotak lagi.' : 'Tersimpan otomatis saat kamu klik di luar kotak.'}
          </p>
        </section>
      </div>
    </RoleGuard>
  );
};

export default StudentDetail;
