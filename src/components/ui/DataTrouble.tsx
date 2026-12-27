'use client';

import { FC, ReactNode, useState } from 'react';
import dynamic from 'next/dynamic';
import { PageLoader } from './PageLoader';

const StatusScene = dynamic(() => import('@/components/landing/StatusScene').then((m) => m.StatusScene), { ssr: false, loading: () => <PageLoader /> });

/** The database did not answer. Everything already saved is still there, so say that first. */
export const DataTrouble: FC<{ retry: () => Promise<unknown> | void; inside?: boolean }> = ({ retry, inside }) => {
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try { await retry(); } finally { setBusy(false); }
  };
  return (
    <StatusScene inside={inside} whole={busy} lines={['Datanya ~macet,~', 'bukan *hilang.*']} text="Server data sedang tidak bisa dihubungi, jadi halamanmu belum bisa ditampilkan. Yang sudah tersimpan tetap aman.">
      <div className="ak-row">
        <button type="button" className="ak-btn" disabled={busy} onClick={again}>{busy ? 'Mencoba lagi' : 'Coba lagi'}</button>
        <a href="/" className="ak-btn ak-btn-soft">Ke halaman awal</a>
      </div>
      <p className="ak-small">Biasanya pulih dalam beberapa menit. Kalau tidak, tulis ke <a href="mailto:hello.akurat@gmail.com">hello.akurat@gmail.com</a>.</p>
    </StatusScene>
  );
};

/** Signed in, but without the profile this side of AKURAT needs. */
export const ProfileMissing: FC<{ lines: string[]; text: string; error?: string; children: ReactNode; inside?: boolean }> = ({ lines, text, error, children, inside }) => (
  <StatusScene inside={inside} whole lines={lines} text={text}>
    <div className="ak-row">{children}</div>
    {error && <p role="alert" className="ak-alert">{error}</p>}
  </StatusScene>
);
