import { useTranslations } from 'next-intl';
import type { InitiativeFilter } from '@/lib/api/endpoints/initiatives';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import { homeInitiativesPath, initiativesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { projectFeatures } from '@/utils/projectFeatures';
import { useInitiativeGroupsQuery } from '@/services/initiatives.service';
import { Skeleton } from '@/components/ui/skeleton';
import { useWidgetInitiativeScope } from '../../hooks/useWidgetInitiativeScope';
import InitiativeHealthBar from './InitiativeHealthBar';
import InitiativesWidgetRow from './InitiativesWidgetRow';
import WidgetEmpty from './WidgetEmpty';
import WidgetMore from './WidgetMore';

const OPEN: InitiativeFilter = { statuses: ['proposed', 'planned', 'active'] };

// What is not done yet: the open initiatives, counted by health in one bar, then listed,
// those that need attention first. One request reads the groups by health with the first
// rows of each. Under them, how many more there are, with a link to the initiatives page.
export default function InitiativesWidget({ widget, project }: WidgetBodyProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards');
  const ws = useWorkspaceSlug();
  const home = project.merged != null;
  const initiativesOn = projectFeatures(project.project, home).initiatives;
  const limit = config.limit ?? 10;
  const scope = useWidgetInitiativeScope(project);
  const { data, isLoading, isError } = useInitiativeGroupsQuery(
    initiativesOn ? scope : null,
    'health',
    OPEN,
    limit,
  );

  if (!initiativesOn) return <WidgetEmpty>{t('initiativesOff')}</WidgetEmpty>;
  if (isLoading || !scope) return <Skeleton className="h-[180px] w-full" />;
  if (isError || !data) return <WidgetEmpty>{t('loadFailed')}</WidgetEmpty>;
  const listed = data.flatMap((group) => group.items).slice(0, limit);
  if (listed.length === 0) return <WidgetEmpty>{t('initiatives.empty')}</WidgetEmpty>;
  const total = data.reduce((sum, group) => sum + group.total, 0);
  return (
    <div className="flex flex-col gap-3">
      <InitiativeHealthBar groups={data} />
      <div className="-mx-2 flex flex-col">
        {listed.map((initiative) => (
          <InitiativesWidgetRow
            key={initiative.id}
            initiative={initiative}
            projectRef={home ? null : project.project.ref}
          />
        ))}
      </div>
      <WidgetMore
        count={total - listed.length}
        href={home ? homeInitiativesPath(ws) : initiativesPath(ws, project.project.ref)}
      />
    </div>
  );
}
