import { WriteMaterial } from '@/features/admin/pages/Library';

export default function Page({ searchParams }: { searchParams: { id?: string; salin?: string } }) {
  return <WriteMaterial id={searchParams.id} copy={searchParams.salin} />;
}
