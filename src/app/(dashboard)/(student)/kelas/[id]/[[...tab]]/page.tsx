import { Suspense } from 'react';
import { StudentClass, type StudentTab } from '@/features/classroom/student/Classes';

const TABS: StudentTab[] = ['tugas', 'materi', 'obrolan', 'nilai'];
export default function Page({ params }: { params: { id: string; tab?: string[] } }) {
  return (
    <Suspense>
      <StudentClass id={params.id} tab={TABS.find((t) => t === params.tab?.[0]) ?? 'tugas'} />
    </Suspense>
  );
}
