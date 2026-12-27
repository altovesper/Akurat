'use client';

import { FC, useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { useExamAuth } from '@/context/ExamAuthContext';
import { InvoiceSheet, type InvoiceData } from '@/components/exam/InvoiceSheet';

const InvoicePage: FC = () => {
  const params = useParams();
  const { user } = useExamAuth();
  const orderId = params.id as string;
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user || !orderId) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/exam/tokens/orders/${orderId}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Invoice tidak dapat dimuat');
      if (!body.invoice) throw new Error('Invoice tersedia setelah pembayaran dikonfirmasi admin.');
      setInvoice(body.invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invoice tidak dapat dimuat');
    }
    setLoading(false);
  }, [user, orderId]);

  useEffect(() => { load(); }, [load]);

  // The browser names the saved PDF after the page title.
  useEffect(() => {
    if (!invoice) return;
    const previous = document.title;
    document.title = invoice.invoiceNo;
    return () => { document.title = previous; };
  }, [invoice]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 size={20} className="animate-spin text-[#9CA3AF]" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-[#475569]">{error || 'Invoice tidak ditemukan.'}</p>
        <Link href="/exam/tokens" className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#4F6EF7] hover:underline">
          <ArrowLeft size={14} /> Kembali ke Token
        </Link>
      </div>
    );
  }

  return (
    <>
      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          .inv-pages, .inv-pages * { visibility: visible; }
          .inv-pages { position: absolute; inset: 0; padding: 0 !important; overflow: visible !important; }
          .inv-sheet { width: 210mm !important; height: 297mm !important; box-shadow: none !important; margin: 0 !important; }
          .no-print { display: none !important; }
          @page { size: A4 portrait; margin: 0; }
        }
      `}</style>

      <div className="no-print mx-auto max-w-[794px] px-4 py-6">
        <div className="flex items-center justify-between">
          <Link href="/exam/tokens" className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]">
            <ArrowLeft size={14} /> Kembali
          </Link>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 rounded-lg bg-[#4F6EF7] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#3D5BE0]"
          >
            <Printer size={15} /> Cetak / Unduh PDF
          </button>
        </div>
      </div>

      <div className="inv-pages overflow-x-auto px-4 pb-12">
        <InvoiceSheet data={invoice} host={typeof window !== 'undefined' ? window.location.host : ''} />
      </div>
    </>
  );
};

export default InvoicePage;
