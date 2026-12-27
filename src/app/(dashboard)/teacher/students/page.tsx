'use client';

import { FC, useCallback, useEffect, useState } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import Link from 'next/link';
import { collection, getDocs, query, where } from '@/lib/client-firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { Search, Users, BookOpen, ClipboardCheck, ChevronRight } from 'lucide-react';

interface Student {
  uid: string;
  displayName: string;
  email: string;
  totalLessons: number;
  totalQuizzes: number;
}

const TeacherStudents: FC = () => {
  const { profile } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const profileUid = profile?.uid;
  const fetchStudents = useCallback(async () => {
    if (!profileUid) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'student'))
      );
        setStudents(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              displayName: data.displayName ?? 'Siswa',
              email: data.email ?? '',
              totalLessons: data.stats?.totalLessons || 0,
              totalQuizzes: data.stats?.totalQuizzes || 0,
            };
          })
        );
      } catch {
        // permission error or network failure — leave empty
      } finally {
        setLoading(false);
      }
  }, [profileUid]);

  useEffect(() => { fetchStudents(); }, [fetchStudents]);
  useLivePoll(fetchStudents);

  const filtered = students.filter(
    (s) =>
      s.displayName.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-5xl pb-24 pt-2 sm:pt-6">
        <header className="mb-6">
          <h1 className="font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">Siswa</h1>
          <p className="mt-1 text-sm text-[#475569]">Pilih siswa untuk melihat progres belajarnya.</p>
        </header>

        <section aria-label="Ringkasan siswa" className="mb-6 grid grid-cols-3 gap-2 rounded-3xl bg-white p-3 ring-1 ring-[#ECE7DF]">
          {[
            { label: 'Siswa terdaftar', value: students.length, icon: Users, tile: 'bg-[#EDF1FE]', color: 'text-[#4F6EF7]' },
            { label: 'Materi diselesaikan', value: students.reduce((a, st) => a + st.totalLessons, 0), icon: BookOpen, tile: 'bg-[#E8F7FE]', color: 'text-[#0EA5E9]' },
            { label: 'Latihan diselesaikan', value: students.reduce((a, st) => a + st.totalQuizzes, 0), icon: ClipboardCheck, tile: 'bg-[#ECFBF2]', color: 'text-[#00A344]' },
          ].map(({ label, value, icon: Icon, tile, color }) => (
            <div key={label} className={`flex items-center gap-3 rounded-2xl p-3.5 ${tile}`}>
              <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 sm:flex"><Icon size={18} className={color} /></span>
              <span className="min-w-0">
                <span className="block font-display text-xl font-extrabold tabular-nums leading-tight text-[#0F172A]">{value}</span>
                <span className="block truncate text-xs text-[#475569]">{label}</span>
              </span>
            </div>
          ))}
        </section>

        <div className="relative mb-4">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau email siswa"
            aria-label="Cari siswa"
            className="w-full rounded-2xl bg-white py-3.5 pl-11 pr-4 text-sm text-[#0F172A] outline-none ring-1 ring-[#ECE7DF] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#4F6EF7]/40"
          />
        </div>
        {search && <p className="mb-3 text-sm text-[#64748B]">{filtered.length} siswa cocok dengan &quot;{search}&quot;</p>}

        <ul className="space-y-2">
          {filtered.map((st) => (
            <li key={st.uid}>
              <Link
                href={`/teacher/students/${st.uid}`}
                className="group flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EDF1FE] font-display text-sm font-extrabold text-[#4F6EF7]">
                  {(st.displayName || '?').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-[#0F172A]">{st.displayName}</span>
                  <span className="block truncate text-sm text-[#64748B]">{st.email}</span>
                </span>
                <span className="hidden shrink-0 text-right text-sm tabular-nums text-[#475569] sm:block">
                  {st.totalLessons} materi, {st.totalQuizzes} latihan
                </span>
                <ChevronRight size={18} className="shrink-0 text-[#94A3B8]" />
              </Link>
            </li>
          ))}
        </ul>

        {filtered.length === 0 && (
          <div className="mt-4 rounded-3xl bg-white p-8 text-center ring-1 ring-[#ECE7DF]">
            <p className="font-semibold text-[#0F172A]">{search ? 'Tidak ada siswa yang cocok' : 'Belum ada siswa'}</p>
            <p className="mt-1 text-sm text-[#64748B]">{search ? 'Coba kata kunci lain, atau cari dengan email.' : 'Siswa muncul di sini setelah mendaftar di AKURAT.'}</p>
            {search && <button type="button" onClick={() => setSearch('')} className="mt-4 rounded-xl bg-[#EDF1FE] px-4 py-2 text-sm font-semibold text-[#4F6EF7]">Hapus pencarian</button>}
          </div>
        )}
      </div>
    </RoleGuard>
  );
};

export default TeacherStudents;
