'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { DataTrouble, ProfileMissing } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { ensureStudentProfile, signOut } from '@/services/auth';
import { getExamUserProfile } from '@/services/exam-auth';

interface AuthGuardProps {
  children: ReactNode;
}

export const AuthGuard: FC<AuthGuardProps> = ({ children }) => {
  const { user, loading, profileStatus, refreshProfile } = useAuth();
  const router = useRouter();
  const [checkingExam, setCheckingExam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  // A signed-in account without a school profile may be an Exam-only account.
  useEffect(() => {
    if (!user || profileStatus !== 'missing') return;
    let cancelled = false;
    setCheckingExam(true);
    getExamUserProfile(user.uid)
      .then((examProfile) => {
        if (!cancelled && examProfile) router.replace('/exam');
      })
      .catch(() => { /* fall through to the recovery notice */ })
      .finally(() => { if (!cancelled) setCheckingExam(false); });
    return () => { cancelled = true; };
  }, [user, profileStatus, router]);

  if (loading || (user && (profileStatus === 'loading' || checkingExam))) return <PageLoader />;
  if (!user) return null;

  if (profileStatus === 'error') return <DataTrouble retry={refreshProfile} />;

  if (profileStatus === 'missing') {
    const createProfile = async () => {
      setBusy(true);
      setError('');
      try {
        await ensureStudentProfile();
        await refreshProfile();
      } catch {
        setError('Gagal membuat profil. Coba lagi.');
      }
      setBusy(false);
    };
    return (
      <ProfileMissing lines={['Akunnya ada,', 'profilnya ~belum.~']} text="Akun ini belum punya profil AKURAT. Lanjutkan sebagai siswa, atau keluar dan masuk dengan akun lain." error={error}>
        <button type="button" className="ak-btn" onClick={createProfile} disabled={busy}>{busy ? 'Membuat profil' : 'Lanjutkan sebagai siswa'}</button>
        <button type="button" className="ak-btn ak-btn-soft" onClick={async () => { await signOut(); router.replace('/login'); }}>Keluar</button>
      </ProfileMissing>
    );
  }

  return <>{children}</>;
};
