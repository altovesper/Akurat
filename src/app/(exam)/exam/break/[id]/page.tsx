'use client';

import { FC, useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Coffee, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const ExamBreakPage: FC = () => {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [timeLeft, setTimeLeft] = useState(0);
  const [totalSec, setTotalSec] = useState(600);
  const [loading, setLoading] = useState(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!user) return;
    const init = async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/msat/sessions/${id}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) { router.push('/exam'); return; }
        const data = await res.json();

        if (data.status === 'completed') { router.push(`/exam/results/${id}`); return; }
        if (data.status === 'in_progress') { router.push(`/exam/session/${id}`); return; }

        const serverNow: number = data.serverNow ?? Date.now();
        const configured = (data.exam?.breakDuration ?? 10) * 60;
        setTotalSec(configured);
        if (data.breakEndsAt) {
          // Use the server clock so a wrong device clock cannot shorten the break.
          const remaining = Math.max(0, Math.ceil((data.breakEndsAt * 1000 - serverNow) / 1000));
          setTimeLeft(remaining);
        }
      } catch { /* ignore */ }
      setLoading(false);
    };
    init();
  }, [user, id, router]);

  // Countdown
  useEffect(() => {
    if (loading || timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          clearInterval(timer);
          router.push(`/exam/session/${id}`);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, timeLeft, id, router]);

  // Poll for admin skip
  useEffect(() => {
    if (loading) return;
    pollRef.current = setInterval(async () => {
      try {
        if (!user) return;
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/msat/sessions/${id}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'in_progress') {
            clearInterval(pollRef.current!);
            router.push(`/exam/session/${id}`);
          }
        }
      } catch { /* ignore */ }
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [loading, user, id, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F5F2]">
        <Loader2 size={28} className="animate-spin text-blue-500" />
      </div>
    );
  }

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const pct = timeLeft > 0 ? Math.min(1, timeLeft / totalSec) : 0;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="rounded-3xl bg-white p-7 text-center ring-1 ring-[#ECE7DF]">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF7E6]">
            <Coffee size={26} className="text-[#D97706]" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0F172A]">Istirahat dulu</h1>
          <p className="mt-1 text-sm text-[#475569]">Stage berikutnya dibuka otomatis saat waktu habis.</p>

          <div className="relative mx-auto mt-6 h-36 w-36">
            <svg className="h-36 w-36 -rotate-90" aria-hidden>
              <circle cx="72" cy="72" r="60" fill="none" stroke="#F1EDE6" strokeWidth="10" />
              <motion.circle
                cx="72" cy="72" r="60" fill="none" stroke="#F59E0B" strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 60}
                animate={{ strokeDashoffset: 2 * Math.PI * 60 * (1 - pct) }}
                transition={{ duration: 0.5 }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center" role="timer" aria-live="off">
              <span className="font-display text-4xl font-black tabular-nums text-[#0F172A]">
                {mins}:{secs.toString().padStart(2, '0')}
              </span>
              <span className="text-xs text-[#64748B]">tersisa</span>
            </div>
          </div>

          <ul className="mt-6 space-y-2 text-left text-sm text-[#475569]">
            <li className="rounded-2xl bg-[#FFF7E6] px-4 py-3">Minum air dan istirahatkan mata dari layar.</li>
            <li className="rounded-2xl bg-[#EDF1FE] px-4 py-3">Tetap di halaman ini. Waktu stage berikutnya mulai berjalan beberapa menit setelah istirahat selesai, walau kamu belum membukanya.</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default ExamBreakPage;
