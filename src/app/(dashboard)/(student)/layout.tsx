'use client';

import type { ReactNode } from 'react';
import { RoleGuard } from '@/components/guards/RoleGuard';

const StudentLayout = ({ children }: { children: ReactNode }) => <RoleGuard allowedRoles={['student', 'admin']}>{children}</RoleGuard>;
export default StudentLayout;
