import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectFeatures } from '@/utils/projectFeatures';
import { velocityAverages } from '@/utils/cycleVelocity';
import { useCycleVelocityQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import CycleVelocityChart from '@/components/common/cycle-report/CycleVelocityChart';
import WidgetEmpty from './WidgetEmpty';

// The issues the last finished cycles planned and got done, against the average done:
// the chart of the cycles' Velocity tab.
export default function VelocityWidget({
  projectKey,
  project,
}: {
  projectKey: string;
  project: ProjectDetail;
}) {
  const t = useTranslations('dashboards');
  const tVelocity = useTranslations('cycles.velocity');
  const cyclesOn = projectFeatures(project.project).cycles;
  const { data, isLoading } = useCycleVelocityQuery(projectKey, cyclesOn);
  const cycles = data?.cycles ?? [];

  if (isLoading) return <Skeleton className="h-[180px] w-full" />;
  if (!cyclesOn || cycles.length === 0) {
    return <WidgetEmpty>{cyclesOn ? tVelocity('emptyTitle') : t('cyclesOff')}</WidgetEmpty>;
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {tVelocity('lastCycles', { count: cycles.length })}
      </p>
      <CycleVelocityChart
        cycles={cycles}
        averageDone={velocityAverages(cycles, 'issues').done}
        hideHeading
      />
    </div>
  );
}
