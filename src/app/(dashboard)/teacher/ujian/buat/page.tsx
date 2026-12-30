import { ExamEditor } from '@/features/classroom/teacher/ExamForm';

export default function Page({ searchParams }: { searchParams: { id?: string; kelas?: string; hari?: string } }) {
  return <ExamEditor id={searchParams.id} klass={searchParams.kelas} day={searchParams.hari} />;
}
