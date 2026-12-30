import { ExamInvoice } from '@/features/exam/pages/Invoice';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamInvoice id={params.id} />;
}
