'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DataTrouble, ProfileMissing } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { useExamAuth } from '@/context/ExamAuthContext';
import { activateExamAccount, examSignOut } from '@/services/exam-auth';

interface ExamAuthGuardProps {
  children: ReactNode;
}

/**
 * Guard component for exam pages.
 * Requires a login and an Exam profile. Verification itself is not a hard
 * block — the dashboard shows an info banner if the account is not verified.
 */
export const ExamAuthGuard: FC<ExamAuthGuardProps> = ({ children }) => {
  const { user, loading, profileStatus, refreshProfile } = useExamAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !user) router.replace('/exam/login');
  }, [loading, user, router]);

  if (loading || (user && profileStatus === 'loading')) return <PageLoader />;
  if (!user) return null;

  if (profileStatus === 'error') return <DataTrouble inside retry={refreshProfile} />;

  if (profileStatus === 'missing') {
    const activate = async () => {
      setBusy(true);
      setError('');
      try {
        const { needsProfileCompletion } = await activateExamAccount();
        await refreshProfile();
        if (needsProfileCompletion) router.replace('/exam/profile?setup=1');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun Exam.');
      }
      setBusy(false);
    };
    return (
      <ProfileMissing inside lines={['Sedikit lagi', 'bisa *ujian.*']} text="Akun ini belum punya profil peserta AKURAT Exam. Aktifkan dulu, lalu lengkapi data identitasmu." error={error}>
        <button type="button" className="ak-btn" onClick={activate} disabled={busy}>{busy ? 'Mengaktifkan' : 'Aktifkan akun Exam'}</button>
        <button type="button" className="ak-btn ak-btn-soft" onClick={async () => { await examSignOut(); router.replace('/exam/login'); }}>Keluar</button>
      </ProfileMissing>
    );
  }

  return <>{children}</>;
};
