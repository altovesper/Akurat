import { PracticeRun } from '@/features/classroom/student/Practice';

export default function Page({ params }: { params: { topicId: string; level: string } }) {
  const level = Math.min(3, Math.max(1, Number(params.level) || 1));
  return <PracticeRun key={`${params.topicId}:${level}`} topicId={params.topicId} level={level} />;
}
