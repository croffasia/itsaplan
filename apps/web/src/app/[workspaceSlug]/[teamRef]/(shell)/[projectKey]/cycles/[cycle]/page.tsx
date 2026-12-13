import { notFound, redirect } from 'next/navigation';
import RequireFeature from '@/components/common/permissions/RequireFeature';
import CyclesPage from '@/features/cycles/CyclesPage';
import CycleDetailPage from '@/features/cycles/CycleDetailPage';
import { cyclesPath, isCyclesView, projectRefOf } from '@/utils/paths';

// One layout of the cycles list (the grouped table, the day track or the velocity), or
// one cycle on its Issues tab.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceSlug: string; teamRef: string; projectKey: string; cycle: string }>;
}) {
  const { workspaceSlug, teamRef, projectKey, cycle } = await params;
  if (isCyclesView(cycle)) {
    return (
      <RequireFeature feature="cycles">
        <CyclesPage view={cycle} />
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
