'use client';

import { FC, ReactNode, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { UserRole } from '@/types/firestore';

interface RoleGuardProps {
  children: ReactNode;
  allowedRoles: UserRole[];
}

function homeFor(role?: UserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'teacher') return '/teacher';
  return '/dashboard';
}

export const RoleGuard: FC<RoleGuardProps> = ({ children, allowedRoles }) => {
  const { user, profile, loading, profileStatus, refreshProfile } = useAuth();
  const router = useRouter();

  const pending = loading || profileStatus === 'loading';
  // A student profile written by the data API has no role field yet.
  const role = (profile?.role ?? (profile ? 'student' : undefined)) as UserRole | undefined;
  const allowed = !!role && allowedRoles.includes(role);
  const denied = !pending && profileStatus !== 'error' && !!user && !allowed;

  useEffect(() => {
    if (denied) router.replace(homeFor(role));
  }, [denied, role, router]);

  if (pending) return <PageLoader />;

  // A failed profile fetch must not look like "not allowed".
  if (profileStatus === 'error' && !profile) return <DataTrouble retry={refreshProfile} />;

  if (!allowed) return null;
  return <>{children}</>;
};
