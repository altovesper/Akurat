'use client';

import Link from 'next/link';
import { FC } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { day, type Moment } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { Page } from '@/features/classroom/shell/Page';
import { Empty, Head, usePages } from '@/features/classroom/ui/kit';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { missingFrom, useParticipant } from '../data';

interface Certificate {
  id: string;
  examTitle: string;
  score: number;
  predikat: string;
  issuedAt: Moment;
  certificateNo: string;
}
export const ExamCertificates: FC = () => {
  const { me } = useParticipant();
  const { data, error, mutate } = useAuthSWR<{ certificates: Certificate[] }>('/api/exam/certificates', { refreshInterval: 30_000 });
  const [shown, pager] = usePages(data?.certificates ?? [], 6);
  if (!data) return error ? <DataTrouble retry={() => mutate()} /> : <PageLoader />;
  const missing = missingFrom(me);
  return (
    <Page title="Sertifikat" scene="examResult">
      <Head title="Sertifikat">Bisa diunduh sebagai PDF, dan nomornya bisa diperiksa siapa saja di halaman verifikasi.</Head>
      {!shown.length ? (
        <Empty
          board={text('0')}
          color="kuning"
          title="Belum ada sertifikat"
          action={
            missing.length ? (
              <Link className="btn" href="/exam/profile">
                Lengkapi data diri
              </Link>
            ) : (
              <Link className="btn l" href="/exam/history">
                Lihat hasil ujian
              </Link>
            )
          }
        >
          Sertifikat terbit setelah hasil ujianmu dibuka dan disetujui admin.{missing.length ? ' Nama dan nomor identitasmu dicetak di sana, jadi lengkapi dulu datanya.' : ''}
        </Empty>
      ) : (
        <>
          <div className="e-certs">
            {shown.map((c) => (
              <Link key={c.id} href={`/exam/certificates/${c.id}`}>
                <span className="bd" style={tint('kuning')}>
                  <Board spec={text(c.predikat)} color="kuning" cell={[8, 5.5]} />
                </span>
                <b>{c.examTitle}</b>
                <span>
                  Skor {c.score}, terbit {day(c.issuedAt)}
                </span>
                <small>{c.certificateNo}</small>
              </Link>
            ))}
          </div>
          {pager}
        </>
      )}
    </Page>
  );
};
