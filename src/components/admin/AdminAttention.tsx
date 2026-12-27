'use client';

import { FC } from 'react';
import Link from 'next/link';
import { BellRing, CheckCircle2, ChevronRight, Radio, AlertCircle, Info } from 'lucide-react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import type { AttentionItem, AttentionSummary, AttentionTone } from '@/lib/admin-attention';

export function useAdminAttention() {
  const { data } = useAuthSWR<AttentionSummary>('/api/admin/attention', { refreshInterval: 20_000 });
  return data;
}

export const TONE_STYLE: Record<AttentionTone, { badge: string; icon: typeof AlertCircle; iconClass: string; label: string }> = {
  urgent: { badge: 'bg-rose-500 text-white', icon: AlertCircle, iconClass: 'bg-rose-50 text-rose-600', label: 'Perlu tindakan' },
  live: { badge: 'bg-emerald-500 text-white', icon: Radio, iconClass: 'bg-emerald-50 text-emerald-600', label: 'Sedang berjalan' },
  info: { badge: 'bg-slate-400 text-white', icon: Info, iconClass: 'bg-slate-100 text-slate-500', label: 'Info' },
};

export const AttentionRow: FC<{ item: AttentionItem; onNavigate?: () => void }> = ({ item, onNavigate }) => {
  const tone = TONE_STYLE[item.tone];
  const Icon = tone.icon;
  return (
    <Link href={item.href} onClick={onNavigate} className="group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-slate-50">
      <span className={`relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.iconClass}`}>
        <Icon size={15} />
        {item.tone === 'live' && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-emerald-500" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-slate-800">{item.title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{item.detail}</span>
      </span>
      <ChevronRight size={15} className="mt-2 shrink-0 text-slate-300 group-hover:text-slate-500" />
    </Link>
  );
};

/** Section inside the notification bell listing what waits for the admin. */
export const AttentionSection: FC<{ data: AttentionSummary | undefined; onNavigate: () => void }> = ({ data, onNavigate }) => {
  const items = data?.items ?? [];
  return (
    <div className="border-b border-gray-100 pb-1.5">
      <p className="px-4 pb-1 pt-3 text-xs font-semibold text-gray-500">
        {items.length > 0 ? 'Perlu tindakan dan yang sedang berjalan' : 'Perlu tindakan'}
      </p>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-4 pb-2 pt-1 text-xs text-gray-500">
          <CheckCircle2 size={14} className="text-emerald-500" /> Tidak ada pembayaran, anomali, atau verifikasi yang menunggu.
        </p>
      ) : (
        <div className="px-1.5">
          {items.map((item) => <AttentionRow key={item.key} item={item} onNavigate={onNavigate} />)}
        </div>
      )}
    </div>
  );
};

/** Strip on the dashboard so the first screen says what to do next. */
export const AttentionStrip: FC<{ data: AttentionSummary | undefined }> = ({ data }) => {
  if (!data || data.items.length === 0) return null;
  return (
    <section aria-label="Perlu perhatian" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
        <BellRing size={15} className="text-rose-500" />
        <h2 className="text-sm font-bold text-slate-900">Perlu perhatian sekarang</h2>
      </div>
      <div className="grid gap-1 p-2 md:grid-cols-2 xl:grid-cols-3">
        {data.items.map((item) => <AttentionRow key={item.key} item={item} />)}
      </div>
    </section>
  );
};
