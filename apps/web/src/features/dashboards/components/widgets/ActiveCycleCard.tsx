import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { ActiveCycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { cycleHealth } from '@/utils/cycleHealth';
import { daysLeft } from '@/utils/cycleDates';
import { formatShortDate } from '@/utils/dates';
import HealthBadge from '@/components/common/HealthBadge';
import CycleBurnup from '@/components/common/cycle-report/CycleBurnup';
import { activeCycleHref, activeCycleOwner } from '../../utils/activeCycle';
import WidgetEmpty from './WidgetEmpty';

// The one running cycle in full: its name, owner and days, its scope, done and added issues,
// how it keeps up with its pace, and its burnup.
export default function ActiveCycleCard({
  cycle,
  project,
}: {
  cycle: ActiveCycle;
  project: ProjectDetail;
}) {
  const t = useTranslations('cycles');
  const tDashboards = useTranslations('dashboards');
  const format = useFormatter();
  const ws = useWorkspaceSlug();
  const home = project.merged != null;
  const health = cycleHealth(cycle);
  const { scope, completed, added } = cycle.summary;
  const owner = activeCycleOwner(cycle, home);
  const done = format.number(completed.issues);

  const figure = (label: string, value: string) => (
    <span className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </span>
  );

  return (
    <div className="[container-type:size] flex h-full flex-col gap-3 widget-fit:[container-type:normal]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Link
          href={activeCycleHref(ws, cycle, home ? null : project.project.ref)}
          dir="auto"
          className="truncate text-sm font-medium hover:underline"
        >
          {cycle.name}
        </Link>
        <span className="text-xs text-muted-foreground">
          {owner && (
            <>
              <span dir="auto">{owner}</span>
              {' · '}
            </>
          )}
          {formatShortDate(cycle.startDate)} – {formatShortDate(cycle.endDate)} ·{' '}
          {t('daysLeft', { days: daysLeft(cycle) })}
        </span>
        {health && (
          <span className="ms-auto">
            <HealthBadge health={health} />
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        {figure(t('report.scope'), format.number(scope.issues))}
        {figure(
          t('report.done'),
          scope.issues > 0
            ? `${done} · ${format.number(completed.issues / scope.issues, { style: 'percent' })}`
            : done,
        )}
        {figure(t('velocity.added'), format.number(added.issues))}
      </div>
      {scope.issues === 0 ? (
        <WidgetEmpty>{tDashboards('cycleEmpty')}</WidgetEmpty>
      ) : (
        <div className="hidden min-h-0 flex-1 flex-col widget-fit:flex [@container(min-height:240px)]:flex">
          <CycleBurnup project={project} cycle={cycle} report={cycle} hideHeading fill />
        </div>
      )}
    </div>
  );
}
