'use client';

import { useTranslations } from 'next-intl';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { velocityAverages } from '@/utils/cycleVelocity';
import { useCycleVelocityQuery } from '@/services/cycles.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import CycleVelocityChart from '@/components/common/cycle-report/CycleVelocityChart';
import CycleVelocityStats from './CycleVelocityStats';
import CycleVelocityTable from './CycleVelocityTable';

// How many issues the last finished cycles planned and finished, with their story points
// when the project estimates in them and the cycles hold some: the averages, a bar per
// cycle, and a row per cycle that opens its summary.
export default function CyclesVelocity({ projectKey }: { projectKey: string }) {
  const t = useTranslations('cycles');
  const { pointsEstimate } = useProjectFeatures();
  const query = useCycleVelocityQuery(projectKey);

  if (query.isLoading) return <ListSkeleton className="px-4 py-6" rowClassName="h-12" />;
  if (!query.data) {
    return <p className="px-4 py-8 text-sm text-muted-foreground">{t('report.loadFailed')}</p>;
  }
  const { cycles } = query.data;
  if (cycles.length === 0) {
    return (
      <EmptyState title={t('velocity.emptyTitle')} description={t('velocity.emptyDescription')} />
    );
  }
  const averages = velocityAverages(cycles, 'issues');
  const withPoints =
    pointsEstimate && cycles.some((cycle) => cycle.planned.points + cycle.added.points > 0);

  return (
    <div className="flex-1 overflow-auto">
      <CycleVelocityStats
        averages={averages}
        points={withPoints ? velocityAverages(cycles, 'points') : null}
      />
      <div className="flex flex-col gap-12 px-4 py-8">
        <CycleVelocityChart cycles={cycles} averageDone={averages.done} />
        <CycleVelocityTable cycles={cycles} withPoints={withPoints} projectKey={projectKey} />
      </div>
    </div>
  );
}
