import { ExamSession } from '@/features/classroom/exam/Session';

export default function Page({ params }: { params: { examId: string } }) {
  return <ExamSession examId={params.examId} />;
}
