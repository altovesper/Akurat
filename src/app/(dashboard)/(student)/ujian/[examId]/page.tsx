import { StudentResult } from '@/features/classroom/student/Result';

export default function Page({ params }: { params: { examId: string } }) {
  return <StudentResult id={params.examId} />;
}
