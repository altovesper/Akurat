import { Suspense } from 'react';
import { TeacherClass, type TeacherTab } from '@/features/classroom/teacher/Classes';

const TABS: TeacherTab[] = ['kegiatan', 'materi', 'siswa', 'nilai', 'obrolan'];
export default function Page({ params }: { params: { id: string; tab?: string[] } }) {
  return (
    <Suspense>
      <TeacherClass id={params.id} tab={TABS.find((t) => t === params.tab?.[0]) ?? 'kegiatan'} />
    </Suspense>
  );
}
