import { ExamResult } from '@/features/exam/pages/Result';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamResult id={params.id} />;
}
