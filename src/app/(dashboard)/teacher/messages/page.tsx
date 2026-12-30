import { Suspense } from 'react';
import { DirectMessages } from '@/features/classroom/chat/Direct';

export default function Page() {
  return (
    <Suspense>
      <DirectMessages base="/teacher/messages" />
    </Suspense>
  );
}
