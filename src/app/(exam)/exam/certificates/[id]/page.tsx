import { ExamCertificate } from '@/features/exam/pages/Certificate';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamCertificate id={params.id} />;
}
