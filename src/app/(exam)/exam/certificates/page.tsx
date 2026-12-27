'use client';

import { FC, useState, useEffect, useCallback } from 'react';
import { useLivePoll } from '@/hooks/useLivePoll';
import { EmptyState } from '@/components/ui/EmptyState';
import Link from 'next/link';
import {
  Award, Loader2, Download, Printer, ChevronRight,
} from 'lucide-react';
import { useExamAuth } from '@/context/ExamAuthContext';

interface Certificate {
  id: string;
  examTitle: string;
  score: number;
  predikat: string;
  issuedAt: { _seconds: number } | null;
  certificateNo: string;
}

const PREDIKAT_STYLES: Record<string, string> = {
  Istimewa: 'text-blue-700 bg-blue-50 ring-blue-200',
  Unggul: 'text-blue-700 bg-blue-50 ring-blue-200',
  Madya: 'text-amber-700 bg-amber-50 ring-amber-200',
  Semenjana: 'text-orange-700 bg-orange-50 ring-orange-200',
  Terbatas: 'text-rose-700 bg-rose-50 ring-rose-200',
};

function formatDate(ts: unknown): string {
  if (!ts) return '-';
  const o = ts as Record<string, unknown>;
  const secs = (o._seconds ?? o.seconds) as number | undefined;
  if (typeof secs === 'number') return new Date(secs * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const d = new Date(ts as string);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

const ExamCertificatesPage: FC = () => {
  const { user } = useExamAuth();
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchCertificates = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/exam/certificates', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCertificates(data.certificates ?? []);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [user]);

  useEffect(() => { fetchCertificates(); }, [fetchCertificates]);
  useLivePoll(fetchCertificates);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 size={20} className="animate-spin text-[#9CA3AF]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-6 sm:pt-10">
      <h1 className="font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">Sertifikat</h1>
      <p className="mt-1 text-sm text-[#475569]">
        Sertifikat diterbitkan oleh admin setelah ujian selesai diverifikasi.
      </p>

      {certificates.length === 0 ? (
        <EmptyState
          className="mt-8"
          tone="blue"
          icon={<Award size={32} />}
          title="Belum ada sertifikat"
          description="Sertifikat akan muncul setelah admin memverifikasi dan menyetujui hasil ujianmu."
          action={
            <Link href="/exam" className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6EF7] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#3D5BE0]">
              Ke Beranda
            </Link>
          }
        />
      ) : (
        <div className="mt-6 space-y-3">
          {certificates.map((cert) => {
            const predStyle = PREDIKAT_STYLES[cert.predikat] ?? 'text-gray-600 bg-gray-50 ring-gray-200';
            return (
              <Link key={cert.id} href={`/exam/certificates/${cert.id}`}
                className="group flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40 sm:p-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FFF7E6]">
                  <Award size={22} className="text-[#D97706]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[#0F172A]">{cert.examTitle}</p>
                  <p className="mt-1 text-sm text-[#475569]">
                    Skor <span className="font-bold text-[#0F172A]">{cert.score}</span>
                    <span className={`ml-2 rounded px-2.5 py-0.5 text-xs font-bold ring-1 ${predStyle}`}>{cert.predikat}</span>
                  </p>
                  <p className="mt-1.5 text-xs text-[#64748B]">Terbit {formatDate(cert.issuedAt)}, nomor {cert.certificateNo}</p>
                </div>
                <span className="hidden shrink-0 items-center gap-1.5 rounded bg-[#EDF1FE] px-4 py-2 text-sm font-semibold text-[#4F6EF7] transition group-hover:bg-[#DFE6FD] sm:inline-flex">
                  <Download size={15} /> Lihat dan unduh
                </span>
                <ChevronRight size={18} className="shrink-0 text-[#94A3B8] sm:hidden" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ExamCertificatesPage;