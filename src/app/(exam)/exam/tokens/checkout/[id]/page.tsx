import { ExamCheckout } from '@/features/exam/pages/Checkout';

export default function Page({ params }: { params: { id: string } }) {
  return <ExamCheckout id={params.id} />;
}
