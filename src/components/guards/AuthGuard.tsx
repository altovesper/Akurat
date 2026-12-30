'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { DataTrouble, ProfileMissing } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { signOut } from '@/services/auth';
import { getExamUserProfile } from '@/services/exam-auth';

interface AuthGuardProps {
  children: ReactNode;
}

export const AuthGuard: FC<AuthGuardProps> = ({ children }) => {
  const { user, loading, profileStatus, refreshProfile } = useAuth();
  const router = useRouter();
  const [checkingExam, setCheckingExam] = useState(false);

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
    return (
      <ProfileMissing lines={['Akunnya ada,', 'profilnya ~belum.~']} text="Akun ini belum punya profil AKURAT. Selesaikan pendaftarannya sebagai siswa atau guru, atau keluar dan masuk dengan akun lain.">
        <button type="button" className="ak-btn" onClick={() => router.push('/register')}>Selesaikan pendaftaran</button>
        <button type="button" className="ak-btn ak-btn-soft" onClick={async () => { await signOut(); router.replace('/login'); }}>Keluar</button>
      </ProfileMissing>
    );
  }

  return <>{children}</>;
};
