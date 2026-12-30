'use client';

import Link from 'next/link';
import { FC, useEffect } from 'react';
import { InvoiceSheet, type InvoiceData } from '@/components/exam/InvoiceSheet';
import { PageLoader } from '@/components/ui/PageLoader';
import { text } from '@/features/classroom/board/Board';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { Back, Empty } from '@/features/classroom/ui/kit';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { Paper } from '../Paper';

export const ExamInvoice: FC<{ id: string }> = ({ id }) => {
  const { data, error } = useAuthSWR<{ invoice: InvoiceData | null }>(`/api/exam/tokens/orders/${id}`, { refreshInterval: 0 });
  const no = data?.invoice?.invoiceNo;
  // The browser names the saved PDF after the page title.
  useEffect(() => {
    if (!no) return;
    const before = document.title;
    document.title = no;
    return () => {
      document.title = before;
    };
  }, [no]);
  if (!data && !error) return <PageLoader />;
  if (!data?.invoice)
    return (
      <Page title="Bukti pembelian" scene="examToken">
        <Empty
          board={text('?')}
          color="kuning"
          title="Bukti pembelian belum ada"
          action={
            <Link className="btn" href="/exam/tokens">
              Kembali ke token
            </Link>
          }
        >
          {data ? 'Bukti pembelian terbit setelah pembayaranmu diterima admin.' : 'Pesanan ini tidak ditemukan, atau milik akun lain.'}
        </Empty>
      </Page>
    );
  return (
    <Page title="Bukti pembelian" scene="examToken" className="e-doc">
      <div className="e-bar">
        <Back href="/exam/tokens">Token</Back>
        <button type="button" className="btn" onClick={() => window.print()}>
          <Icon name="download" />
          Cetak atau simpan PDF
        </button>
      </div>
      <Paper width={794} height={1123}>
        <InvoiceSheet data={data.invoice} host={window.location.host} />
      </Paper>
    </Page>
  );
};
