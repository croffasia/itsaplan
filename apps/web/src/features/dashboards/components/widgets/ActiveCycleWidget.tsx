import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectFeatures } from '@/utils/projectFeatures';
import { usePlannedCyclesQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import WidgetEmpty from './WidgetEmpty';

// The body of a widget that follows the cycle running now, rendered by `children` for
// that cycle. A saved widget stays on a project whose cycles were turned off, so it
// says that instead.
export default function ActiveCycleWidget({
  project,
  children,
}: {
  project: ProjectDetail;
  children: (cycle: Cycle) => ReactNode;
}) {
  const t = useTranslations('dashboards');
  const cyclesOn = projectFeatures(project.project).cycles;
  const { data, isLoading } = usePlannedCyclesQuery(
    cyclesOn ? { projectKey: project.project.ref } : null,
  );
  if (isLoading) return <Skeleton className="h-[180px] w-full" />;
  const cycle = cyclesOn
    ? data?.find((c) => c.status === 'active' && c.current !== false)
    : undefined;
  if (!cycle) {
    return <WidgetEmpty>{t(cyclesOn ? 'noActiveCycle' : 'cyclesOff')}</WidgetEmpty>;
  }
  return children(cycle);
}
