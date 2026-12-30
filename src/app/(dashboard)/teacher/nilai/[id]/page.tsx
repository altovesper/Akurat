import { GradingPage } from '@/features/classroom/teacher/Grading';

export default function Page({ params, searchParams }: { params: { id: string }; searchParams: { siswa?: string } }) {
  return <GradingPage id={params.id} student={searchParams.siswa} />;
}
