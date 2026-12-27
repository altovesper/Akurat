'use client';

import { FC, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';

/** Signed-in people skip the landing page. */
export const SignedInRedirect: FC = () => {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) router.push(profile?.role === 'teacher' ? '/teacher' : '/dashboard');
  }, [loading, user, profile, router]);
  return null;
};
