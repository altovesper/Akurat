'use client';

import type { ReactNode } from 'react';
import { RoleGuard } from '@/components/guards/RoleGuard';

const TeacherLayout = ({ children }: { children: ReactNode }) => <RoleGuard allowedRoles={['teacher', 'admin']}>{children}</RoleGuard>;
export default TeacherLayout;
