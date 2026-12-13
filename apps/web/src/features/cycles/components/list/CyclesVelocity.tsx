'use client';

import { useTranslations } from 'next-intl';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { velocityAverages } from '@/utils/cycleVelocity';
import { cyclePath, homeCyclePath } from '@/utils/paths';
import { useCycleVelocityQuery, useTeamCycleVelocityQuery } from '@/services/cycles.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import CycleVelocityChart from '@/components/common/cycle-report/CycleVelocityChart';
import CycleVelocityStats from './CycleVelocityStats';
import CycleVelocityTable from './CycleVelocityTable';

// Whose velocity: a project's, over the cycles it planned into, or under Home a team's, over
// its own cycles.
type VelocitySource = { projectKey: string } | { teamId: number };

// How many issues the last finished cycles planned and finished, with their story points
// when they hold some and, in a project, the project estimates in them: the averages, a bar
// per cycle, and a row per cycle that opens its summary.
export default function CyclesVelocity({ source }: { source: VelocitySource }) {
  const t = useTranslations('cycles');
  const ws = useWorkspaceSlug();
  const { pointsEstimate } = useProjectFeatures();
  const inProject = 'projectKey' in source;
  const projectQuery = useCycleVelocityQuery(inProject ? source.projectKey : '', inProject);
  const teamQuery = useTeamCycleVelocityQuery(inProject ? 0 : source.teamId, !inProject);
  const query = inProject ? projectQuery : teamQuery;

  if (query.isLoading) return <ListSkeleton className="px-(--page-x) py-6" rowClassName="h-12" />;
  if (!query.data) {
    return (
      <p className="px-(--page-x) py-8 text-sm text-muted-foreground">{t('report.loadFailed')}</p>
    );
  }
  const { cycles } = query.data;
  if (cycles.length === 0) {
    return (
      <EmptyState title={t('velocity.emptyTitle')} description={t('velocity.emptyDescription')} />
    );
  }
  const averages = velocityAverages(cycles, 'issues');
  const withPoints =
    (!inProject || pointsEstimate) &&
    cycles.some((cycle) => cycle.planned.points + cycle.added.points > 0);
  const href = (cycleId: number) =>
    inProject
      ? cyclePath(ws, source.projectKey, cycleId, 'progress')
      : homeCyclePath(ws, cycleId, 'progress');

  return (
    <div className="flex-1 overflow-auto pt-3 pb-4">
      <div className="border-t">
        <CycleVelocityStats
          averages={averages}
          points={withPoints ? velocityAverages(cycles, 'points') : null}
        />
      </div>
      <div className="px-(--page-x) py-8">
        <CycleVelocityChart cycles={cycles} averageDone={averages.done} />
      </div>
      <CycleVelocityTable cycles={cycles} withPoints={withPoints} href={href} />
    </div>
  );
}
