import { ExamBreak } from '@/features/exam/pages/Break';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamBreak id={params.id} />;
}
