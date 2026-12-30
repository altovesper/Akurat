import { MaterialEditor } from '@/features/classroom/teacher/MaterialForm';

export default function Page({ searchParams }: { searchParams: { id?: string; salin?: string } }) {
  return <MaterialEditor id={searchParams.id} copy={searchParams.salin} />;
}
