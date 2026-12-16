import { notFound } from 'next/navigation';
import RequireFeature from '@/components/common/permissions/RequireFeature';
import CycleDetailPage from '@/features/cycles/CycleDetailPage';

export default async function Page({ params }: { params: Promise<{ cycle: string }> }) {
  const id = Number((await params).cycle);
  if (!Number.isInteger(id) || id <= 0) notFound();

  return (
    <RequireFeature feature="cycles">
      <CycleDetailPage cycleId={id} tab="progress" />
    </RequireFeature>
  );
}
