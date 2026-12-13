import { notFound, redirect } from 'next/navigation';
import CyclesHomePage from '@/features/cycles/CyclesHomePage';
import CycleDetailPage from '@/features/cycles/CycleDetailPage';
import { homeCyclesPath } from '@/utils/paths';

// The Timeline or Velocity tab of the cycles under Home, or one cycle on its Issues tab.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceSlug: string; cycle: string }>;
}) {
  const { workspaceSlug, cycle } = await params;
  if (cycle === 'timeline' || cycle === 'velocity') return <CyclesHomePage tab={cycle} />;
  const id = Number(cycle);
  if (!Number.isInteger(id)) redirect(homeCyclesPath(workspaceSlug));
  if (id <= 0) notFound();
  return <CycleDetailPage cycleId={id} tab="issues" home />;
}
