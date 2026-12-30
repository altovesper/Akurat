'use client';

import { ReactNode } from 'react';
import { ExamAuthProvider } from '@/context/ExamAuthContext';
import { ExamFrame } from '@/features/exam/ExamFrame';

export default function ExamLayout({ children }: { children: ReactNode }) {
  return (
    <ExamAuthProvider>
      <ExamFrame>{children}</ExamFrame>
    </ExamAuthProvider>
  );
}
