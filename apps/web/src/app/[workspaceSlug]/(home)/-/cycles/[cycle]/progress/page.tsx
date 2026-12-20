import { notFound } from 'next/navigation';
import CyclesHomePage from '@/features/cycles/CyclesHomePage';
import CycleDetailPage from '@/features/cycles/CycleDetailPage';

// A cycle's Progress tab. The static segment wins over [cycle]/[team], so the velocity of a
// team whose ref is "progress" lands here too.
export default async function Page({ params }: { params: Promise<{ cycle: string }> }) {
  const { cycle } = await params;
  if (cycle === 'velocity') return <CyclesHomePage tab="velocity" teamRef="progress" />;
  const id = Number(cycle);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return <CycleDetailPage cycleId={id} tab="progress" home />;
}
