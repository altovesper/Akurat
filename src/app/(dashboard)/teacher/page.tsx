'use client';

import { FC, useCallback, useEffect, useState } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import Link from 'next/link';
import { collection, getDocs, query, where } from '@/lib/client-firestore';
import { db } from '@/lib/firebase';
import { BookOpen, ChevronRight, ClipboardCheck, FileQuestion, GraduationCap, MessageCircle, Plus, TrendingUp, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleGuard } from '@/components/guards/RoleGuard';

interface StudentRow { uid: string; displayName: string; totalLessons: number; lastLoginAt: string; }

const TeacherDashboard: FC = () => {
  const { profile } = useAuth();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [materialCount, setMaterialCount] = useState(0);
  const [questionCount, setQuestionCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const profileUid = profile?.uid;
  const fetchDashboard = useCallback(async () => {
    if (!profileUid) return;
    const [studentsRes, materialRes, questionRes] = await Promise.allSettled([
      getDocs(query(collection(db, 'users'), where('role', '==', 'student'))),
      getDocs(collection(db, 'materials')),
      getDocs(collection(db, 'question_bank')),
    ]);
    if (studentsRes.status === 'fulfilled') {
      setStudents(studentsRes.value.docs.map((document) => {
        const data = document.data();
        return {
          uid: document.id,
          displayName: data.displayName ?? 'Siswa',
          totalLessons: data.stats?.totalLessons || 0,
          lastLoginAt: data.lastLoginAt?.toDate?.()?.toLocaleDateString('id-ID') || '-',
        };
      }));
    }
    if (materialRes.status === 'fulfilled') setMaterialCount(materialRes.value.size);
    if (questionRes.status === 'fulfilled') setQuestionCount(questionRes.value.size);
    setLoading(false);
  }, [profileUid]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);
  useLivePoll(fetchDashboard);

  if (loading || !profile) return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );

  const avgLessons = students.length ? Math.round(students.reduce((total, student) => total + student.totalLessons, 0) / students.length) : 0;
  const topStudents = [...students].sort((a, b) => b.totalLessons - a.totalLessons).slice(0, 5);
  const firstName = profile.displayName?.split(' ')[0] || 'Guru';
  const today = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const stats = [
    { label: 'Siswa terdaftar', value: students.length, icon: Users, tile: 'bg-[#EDF1FE]', iconColor: 'text-[#4F6EF7]' },
    { label: 'Materi belajar', value: materialCount, icon: BookOpen, tile: 'bg-[#E8F7FE]', iconColor: 'text-[#0EA5E9]' },
    { label: 'Soal tersimpan', value: questionCount, icon: FileQuestion, tile: 'bg-[#FFF7E6]', iconColor: 'text-[#D97706]' },
    { label: 'Materi selesai per siswa', value: avgLessons, icon: TrendingUp, tile: 'bg-[#ECFBF2]', iconColor: 'text-[#00A344]' },
  ];
  const quickActions = [
    { href: '/teacher/kelas', label: 'Kelola kelas', detail: 'Atur kelas dan anggota', icon: GraduationCap, tile: 'bg-[#EDF1FE] text-[#4F6EF7]' },
    { href: '/teacher/materials', label: 'Tambah materi', detail: 'Terbitkan bahan belajar', icon: Plus, tile: 'bg-[#ECFBF2] text-[#00A344]' },
    { href: '/teacher/ujian', label: 'Kelola ujian', detail: 'Jadwal dan hasil ujian', icon: ClipboardCheck, tile: 'bg-[#FFF7E6] text-[#D97706]' },
    { href: '/teacher/messages', label: 'Buka pesan', detail: 'Ngobrol dengan siswa', icon: MessageCircle, tile: 'bg-[#E8F7FE] text-[#0EA5E9]' },
  ];

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-6xl pb-24 pt-2 sm:pt-6">
        <div className="mb-6">
          <p className="text-sm capitalize text-[#64748B]">{today}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">Halo, {firstName}</h1>
        </div>

        <section className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#4F6EF7] to-[#38BDF8] p-6 text-white sm:p-7">
          <img src="/icons/topic-chemistry-flask.svg" alt="" className="pointer-events-none absolute right-6 top-1/2 hidden h-28 w-auto -translate-y-1/2 sm:block" />
          <div className="max-w-lg">
            <h2 className="font-display text-xl font-extrabold">Apa yang mau dikerjakan hari ini?</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-white/85">Siapkan ujian untuk kelasmu atau terbitkan materi baru untuk siswa.</p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/teacher/ujian" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#0F172A] transition hover:bg-[#F8FAFF]"><ClipboardCheck size={16} className="text-[#4F6EF7]" /> Kelola ujian</Link>
              <Link href="/teacher/materials" className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1E293B]"><Plus size={16} /> Tambah materi</Link>
            </div>
          </div>
        </section>

        <section aria-label="Ringkasan" className="mb-6 grid grid-cols-2 gap-2 rounded-3xl bg-white p-3 ring-1 ring-[#ECE7DF] lg:grid-cols-4">
          {stats.map((stat) => { const Icon = stat.icon; return (
            <div key={stat.label} className={`flex items-center gap-3 rounded-2xl p-3.5 ${stat.tile}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80"><Icon size={18} className={stat.iconColor} /></span>
              <span className="min-w-0">
                <span className="block font-display text-xl font-extrabold tabular-nums leading-tight text-[#0F172A]">{stat.value}</span>
                <span className="block truncate text-xs text-[#475569]">{stat.label}</span>
              </span>
            </div>
          ); })}
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.85fr)]">
          <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-[#ECE7DF]">
            <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
              <div><h2 className="font-display text-lg font-extrabold text-[#0F172A]">Siswa paling aktif</h2><p className="mt-0.5 text-sm text-[#64748B]">Diurutkan dari materi yang paling banyak diselesaikan</p></div>
              <Link href="/teacher/students" className="shrink-0 rounded-full bg-[#EDF1FE] px-3.5 py-1.5 text-sm font-semibold text-[#4F6EF7] transition hover:bg-[#DFE6FD]">Semua siswa</Link>
            </div>
            {topStudents.length === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDF1FE] text-[#4F6EF7]"><Users size={20} /></span>
                <p className="font-semibold text-[#0F172A]">Belum ada data siswa</p>
                <p className="mt-1 max-w-xs text-sm text-[#64748B]">Datanya muncul setelah siswa mulai belajar di AKURAT.</p>
              </div>
            ) : (
              <ul className="space-y-1 px-3 pb-3">{topStudents.map((student) => (
                <li key={student.uid}>
                  <Link href={`/teacher/students/${student.uid}`} className="group flex items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-[#F7F5F2]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDF1FE] font-display text-sm font-extrabold text-[#4F6EF7]">{student.displayName.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-[#0F172A]">{student.displayName}</span><span className="mt-0.5 block truncate text-sm text-[#64748B]">Aktif terakhir {student.lastLoginAt}</span></span>
                    <span className="shrink-0 text-sm tabular-nums text-[#475569]"><span className="font-bold text-[#0F172A]">{student.totalLessons}</span> materi</span>
                  </Link>
                </li>
              ))}</ul>
            )}
          </section>

          <section className="rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF]">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">Pintasan</h2>
            <ul className="mt-3 space-y-1">{quickActions.map((action) => { const Icon = action.icon; return (
              <li key={action.href}>
                <Link href={action.href} className="group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 transition hover:bg-[#F7F5F2]">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${action.tile}`}><Icon size={18} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold text-[#0F172A]">{action.label}</span><span className="block truncate text-sm text-[#64748B]">{action.detail}</span></span>
                  <ChevronRight size={16} className="text-[#94A3B8]" />
                </Link>
              </li>
            ); })}</ul>
          </section>
        </div>
      </div>
    </RoleGuard>
  );
};

export default TeacherDashboard;
