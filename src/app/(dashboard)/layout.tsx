import type { ReactNode } from 'react';
import { AuthGuard } from '@/components/guards/AuthGuard';
import { Shell } from '@/features/classroom/shell/Shell';

const DashboardLayout = ({ children }: { children: ReactNode }) => (
  <AuthGuard>
    <Shell>{children}</Shell>
  </AuthGuard>
);
export default DashboardLayout;
