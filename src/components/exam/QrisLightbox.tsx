'use client';

import { FC, useEffect, useState } from 'react';
import { Download, Minus, Plus, X } from 'lucide-react';

/** Full-screen QRIS so it is easy to scan from another phone or to save. */
export const QrisLightbox: FC<{ src: string; payee: string; onClose: () => void }> = ({ src, payee, onClose }) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QRIS diperbesar"
      className="fixed inset-0 z-[90] flex flex-col bg-[#0F172A]/90 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <div>
          <p className="text-sm font-bold">Scan QRIS</p>
          <p className="text-[11px] text-white/70">Penerima: {payee}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
          <X size={20} />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-auto p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`QRIS pembayaran atas nama ${payee}`}
          onClick={() => setZoom((z) => (z >= 2 ? 1 : z + 0.5))}
          className="max-h-[78vh] w-auto cursor-zoom-in rounded-2xl bg-white shadow-2xl transition-transform duration-200"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
        />
      </div>

      <div className="flex items-center justify-center gap-2 px-4 pb-6 pt-2">
        <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Perkecil" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
          <Minus size={18} />
        </button>
        <a href={src} download="QRIS-AKURAT.webp" className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-[#0F172A] hover:bg-white/90">
          <Download size={16} /> Simpan QRIS
        </a>
        <button type="button" onClick={() => setZoom((z) => Math.min(2, z + 0.5))} disabled={zoom >= 2} aria-label="Perbesar" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
};
