import { notFound, redirect } from 'next/navigation';
import RequireFeature from '@/components/common/permissions/RequireFeature';
import CyclesPage from '@/features/cycles/CyclesPage';
import CycleDetailPage from '@/features/cycles/CycleDetailPage';
import { cyclesPath, projectRefOf } from '@/utils/paths';

// The Velocity tab of the cycles list, or one cycle on its Issues tab. Any other word, such
// as `table` of earlier versions, leads back to the list.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceSlug: string; teamRef: string; projectKey: string; cycle: string }>;
}) {
  const { workspaceSlug, teamRef, projectKey, cycle } = await params;
  if (cycle === 'velocity') {
    return (
      <RequireFeature feature="cycles">
        <CyclesPage tab={cycle} />
      </RequireFeature>
    );
  }
  const id = Number(cycle);
  if (!Number.isInteger(id)) redirect(cyclesPath(workspaceSlug, projectRefOf(teamRef, projectKey)));
  if (id <= 0) notFound();

  return (
    <RequireFeature feature="cycles">
      <CycleDetailPage cycleId={id} tab="issues" />
    </RequireFeature>
  );
}
