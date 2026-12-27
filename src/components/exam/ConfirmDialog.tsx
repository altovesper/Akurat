'use client';

import { FC, ReactNode, useEffect, useRef } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** In-page replacement for window.confirm: a sheet on phones, a card on larger screens. */
export const ConfirmDialog: FC<ConfirmDialogProps> = ({
  open, title, children, confirmLabel, cancelLabel = 'Kembali', tone = 'primary', busy = false, onConfirm, onClose,
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const danger = tone === 'danger';
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Tutup" onClick={() => !busy && onClose()} className="absolute inset-0 bg-[#0F172A]/45" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative w-full max-w-sm rounded-t-[28px] bg-white px-6 pb-6 pt-5 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] sm:rounded-[24px]"
      >
        <span className="mx-auto mb-4 block h-1 w-10 rounded-full bg-[#E2E8F0] sm:hidden" aria-hidden="true" />
        <button type="button" onClick={onClose} disabled={busy} aria-label="Tutup" className="absolute right-4 top-4 hidden rounded-full p-1.5 text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#475569] sm:block">
          <X size={16} />
        </button>
        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${danger ? 'bg-[#FFF1F2] text-[#E11D48]' : 'bg-[#EDF1FE] text-[#4F6EF7]'}`}>
          <AlertTriangle size={22} />
        </span>
        <h2 id="confirm-dialog-title" className="mt-4 font-display text-lg font-extrabold leading-snug text-[#0F172A]">{title}</h2>
        {children && <div className="mt-2 text-sm leading-relaxed text-[#475569]">{children}</div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex-1 rounded-2xl bg-[#F1F5F9] py-3 text-sm font-bold text-[#334155] hover:bg-[#E2E8F0] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold text-white disabled:opacity-70 ${danger ? 'bg-[#E11D48] hover:bg-[#BE123C]' : 'bg-[#4F6EF7] hover:bg-[#3D5BE0]'}`}
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
