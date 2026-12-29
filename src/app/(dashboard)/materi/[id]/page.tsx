import { Reader } from '@/features/classroom/student/Reader';

export default function Page({ params }: { params: { id: string } }) {
  return <Reader id={params.id} />;
}
