import { useTranslations } from 'next-intl';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import { projectFeatures } from '@/utils/projectFeatures';
import { useActiveCyclesQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import { useWidgetCyclesSource } from '../../hooks/useWidgetCyclesSource';
import ActiveCycleCard from './ActiveCycleCard';
import ActiveCycleRow from './ActiveCycleRow';
import WidgetEmpty from './WidgetEmpty';

// The cycles running now, read in one request with their figures and day series: one in
// full with its burnup, several as rows against their pace. It follows the cycles as they
// start and end. On a Home dashboard it reads every project's, or the one it is set to.
export default function ActiveCyclesWidget({ widget, project }: WidgetBodyProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards');
  const home = project.merged != null;
  const cyclesOn = projectFeatures(project.project, home).cycles;
  const source = useWidgetCyclesSource(project, config.projectId);
  const { data, isLoading, isError } = useActiveCyclesQuery(cyclesOn ? source : null);

  if (!cyclesOn) return <WidgetEmpty>{t('cyclesOff')}</WidgetEmpty>;
  if (isLoading || !source) return <Skeleton className="h-[180px] w-full" />;
  if (isError || !data) return <WidgetEmpty>{t('loadFailed')}</WidgetEmpty>;
  if (data.length === 0) return <WidgetEmpty>{t('noActiveCycle')}</WidgetEmpty>;
  if (data.length === 1) return <ActiveCycleCard cycle={data[0]} project={project} />;
  return (
    <div className="-mx-2 flex flex-col">
      {data.map((cycle) => (
        <ActiveCycleRow
          key={cycle.id}
          cycle={cycle}
          projectRef={home ? null : project.project.ref}
        />
      ))}
    </div>
  );
}
