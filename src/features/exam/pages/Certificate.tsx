'use client';

import Link from 'next/link';
import { FC, useEffect } from 'react';
import { PageLoader } from '@/components/ui/PageLoader';
import { text } from '@/features/classroom/board/Board';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { Back, Empty, useCopy } from '@/features/classroom/ui/kit';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { CertificateSheets, type CertificateData } from '@/components/exam/CertificateSheets';

export const ExamCertificate: FC<{ id: string }> = ({ id }) => {
  const { data, error } = useAuthSWR<CertificateData>(`/api/exam/certificates/${id}`, { refreshInterval: 0 });
  const copy = useCopy();
  const no = data?.certificate.certificateNo;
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
  if (!data)
    return (
      <Page title="Sertifikat" scene="examResult">
        <Empty
          board={text('?')}
          color="kuning"
          title="Sertifikat ini tidak bisa dibuka"
          action={
            <Link className="btn" href="/exam/certificates">
              Semua sertifikat
            </Link>
          }
        >
          Mungkin sudah dicabut, atau diterbitkan untuk akun lain. Kalau menurutmu keliru, hubungi admin.
        </Empty>
      </Page>
    );
  const link = `${window.location.origin}/verifikasi/${no}`;
  return (
    <Page title={data.certificate.examTitle} scene="examResult" className="e-doc e-lie">
      <div className="e-bar">
        <Back href="/exam/certificates">Semua sertifikat</Back>
        <div className="br2">
          <button type="button" className="btn l" onClick={() => copy(link, 'Tautan verifikasinya tersalin.')}>
            <Icon name="link" />
            Salin tautan verifikasi
          </button>
          <button type="button" className="btn" onClick={() => window.print()}>
            <Icon name="download" />
            Cetak atau simpan PDF
          </button>
        </div>
      </div>
      <CertificateSheets {...data} />
    </Page>
  );
};
