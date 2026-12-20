import { useTranslations } from 'next-intl';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import { projectFeatures } from '@/utils/projectFeatures';
import { useActiveLoadQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import { useWidgetCyclesSource } from '../../hooks/useWidgetCyclesSource';
import { openLoad, type LoadMeasure, type PersonLoad } from '../../utils/peopleLoad';
import PeopleLoadList from './PeopleLoadList';
import WidgetEmpty from './WidgetEmpty';

// How much each person holds: on the running cycles, against what they usually complete in
// one, read in one request; or every open issue of the dashboard, counted from the issues
// the board already has. In issues, story points or estimated time.
export default function PeopleLoadWidget({ widget, project }: WidgetBodyProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards');
  const home = project.merged != null;
  const features = projectFeatures(project.project, home);
  const measure: LoadMeasure = config.measure ?? 'issues';
  const onCycles = config.loadSource !== 'open';
  const source = useWidgetCyclesSource(project, config.projectId);
  const { data, isLoading, isError } = useActiveLoadQuery(
    onCycles && features.cycles ? source : null,
  );

  if (!onCycles) {
    return <PeopleLoadList project={project} rows={openLoad(project, measure)} measure={measure} />;
  }
  if (!features.cycles) return <WidgetEmpty>{t('cyclesOff')}</WidgetEmpty>;
  if (isLoading || !source) return <Skeleton className="h-[180px] w-full" />;
  if (isError || !data) return <WidgetEmpty>{t('loadFailed')}</WidgetEmpty>;
  if (data.planned.issues === 0) return <WidgetEmpty>{t('noActiveCycle')}</WidgetEmpty>;
  const rows: PersonLoad[] = data.people
    .map((p) => ({ userId: p.userId, held: p.planned[measure], usual: p.usual?.[measure] ?? null }))
    .filter((p) => p.held > 0);
  return <PeopleLoadList project={project} rows={rows} measure={measure} />;
}
