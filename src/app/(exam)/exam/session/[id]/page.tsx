import { ExamSession } from '@/features/exam/pages/Session';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamSession id={params.id} />;
}
