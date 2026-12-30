import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthGuard } from '@/components/guards/AuthGuard';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { AdminFrame } from '@/features/admin/AdminFrame';

export const metadata: Metadata = { title: 'AKURAT Admin' };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <RoleGuard allowedRoles={['admin']}>
        <AdminFrame>{children}</AdminFrame>
      </RoleGuard>
    </AuthGuard>
  );
}
