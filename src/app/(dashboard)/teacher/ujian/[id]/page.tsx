import { ExamResultsPage } from '@/features/classroom/teacher/Results';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamResultsPage id={params.id} />;
}
