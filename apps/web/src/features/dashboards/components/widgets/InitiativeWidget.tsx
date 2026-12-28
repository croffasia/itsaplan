import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { WidgetBodyProps } from '@/utils/dashboardWidgetKinds';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { formatDate } from '@/utils/dates';
import { STATUS_META } from '@/utils/initiativeMeta';
import { initiativeLink } from '@/utils/paths';
import { useInitiativeProgressQuery } from '@/services/initiatives.service';
import { Skeleton } from '@/components/ui/skeleton';
import HealthBadge from '@/components/common/HealthBadge';
import ProgressBar from '@/components/common/ProgressBar';
import { colorDot } from '@/components/common/fields/colorDot';
import InitiativeWidgetBurnup from './InitiativeWidgetBurnup';
import WidgetEmpty from './WidgetEmpty';

// One initiative the widget is set to, read in one request: its status, health, owner,
// target date and progress, and its burnup with the finish date forecast at its pace.
export default function InitiativeWidget({ widget, project }: WidgetBodyProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards');
  const tInitiatives = useTranslations('initiatives');
  const ws = useWorkspaceSlug();
  const id = config.initiativeId ?? null;
  const { data, isLoading, isError } = useInitiativeProgressQuery(id);

  if (id == null) return <WidgetEmpty setup>{t('initiative.pick')}</WidgetEmpty>;
  if (isLoading) return <Skeleton className="h-[180px] w-full" />;
  if (isError || !data) return <WidgetEmpty setup>{t('initiative.unavailable')}</WidgetEmpty>;
  const { initiative } = data;
  const projectRef = project.merged ? null : project.project.ref;
  return (
    <div className="[container-type:size] flex h-full flex-col gap-3 widget-fit:[container-type:normal]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={initiativeLink(ws, initiative.id, projectRef)}
          dir="auto"
          className="truncate text-sm font-medium hover:underline"
        >
          {initiative.title}
        </Link>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {colorDot(STATUS_META[initiative.status].color)}
          {tInitiatives(`status.${initiative.status}`)}
        </span>
        <span className="ms-auto">
          <HealthBadge health={initiative.health} />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="w-40">
          <ProgressBar progress={initiative.progress} wide />
        </span>
        {initiative.owner && <span dir="auto">{initiative.owner.name}</span>}
        {initiative.targetDate && (
          <span>{t('initiative.target', { date: formatDate(initiative.targetDate) })}</span>
        )}
      </div>
      <InitiativeWidgetBurnup burnup={data.burnup} />
    </div>
  );
}
