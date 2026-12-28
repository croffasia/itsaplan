import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import type { VelocityOwner } from '@/lib/api/endpoints/cycles';
import { AVERAGE_OVER } from '@/utils/cycleVelocity';
import { useWorkspaceCycleVelocityQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import { useWidgetCyclesSource } from '../../hooks/useWidgetCyclesSource';
import TeamVelocityRow, { VELOCITY_CYCLES } from './TeamVelocityRow';
import WidgetEmpty from './WidgetEmpty';

// On a Home dashboard, the velocity of each project with its own cycles and each team with
// team cycles, read in one request: what a finished cycle completes on average, how much of
// what it planned, and a bar per finished cycle. The API sends them by team, a team's own
// cycles first, so each team is a group under its name. The rows are subgrids of one grid, so
// the columns line up across the groups.
export default function TeamVelocityWidget({ widget, project }: WidgetBodyProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards');
  const tVelocity = useTranslations('cycles.velocity');
  const source = useWidgetCyclesSource(project);
  const home = source && 'workspaceId' in source ? source : null;
  const { data, isLoading, isError } = useWorkspaceCycleVelocityQuery(
    home?.workspaceId ?? 0,
    home?.projectIds ?? null,
    home != null,
  );
  const unit = config.measure === 'points' ? 'points' : 'issues';

  if (isLoading || !home) return <Skeleton className="h-[180px] w-full" />;
  if (isError || !data) return <WidgetEmpty>{t('loadFailed')}</WidgetEmpty>;
  if (data.owners.length === 0) return <WidgetEmpty>{tVelocity('emptyTitle')}</WidgetEmpty>;

  const teams: { ref: string; name: string; owners: VelocityOwner[] }[] = [];
  for (const owner of data.owners) {
    const last = teams.at(-1);
    if (last?.ref === owner.teamRef) last.owners.push(owner);
    else teams.push({ ref: owner.teamRef, name: owner.teamName, owners: [owner] });
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        {t(`measures.${unit}`)} · {tVelocity('averageOver', { count: AVERAGE_OVER })}
      </p>
      <div className="-mx-2 grid grid-cols-[minmax(0,1fr)_repeat(2,minmax(4.5rem,auto))_auto] gap-x-8 text-sm">
        <div className="col-span-full grid grid-cols-subgrid px-2 pb-1 text-xs whitespace-nowrap text-muted-foreground">
          <span />
          <span className="text-end">{tVelocity('done')}</span>
          <span className="text-end">{t('teamVelocity.ofPlan')}</span>
          <span className="text-end">{tVelocity('lastCycles', { count: VELOCITY_CYCLES })}</span>
        </div>
        {teams.map((team, i) => (
          <Fragment key={team.ref}>
            {i > 0 && <div className="col-span-full mx-2 my-2 border-t" />}
            <h3 dir="auto" className="col-span-full truncate px-2 py-1.5 font-medium">
              {team.name}
            </h3>
            {team.owners.map((owner) => (
              <TeamVelocityRow
                key={owner.projectId != null ? `p${owner.projectId}` : `t${owner.teamId}`}
                owner={owner}
                unit={unit}
              />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
