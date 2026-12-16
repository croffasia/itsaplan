import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import { useCycleReportQuery } from '@/services/cycles.service';
import { Skeleton } from '@/components/ui/skeleton';
import CycleWidgetCaption from './CycleWidgetCaption';
import WidgetEmpty from './WidgetEmpty';

// A block of a cycle's report, rendered by `children`, under a caption naming the cycle.
export default function CycleReportWidget({
  cycle,
  children,
}: {
  cycle: Cycle;
  children: (report: CycleReport) => ReactNode;
}) {
  const t = useTranslations('dashboards');
  const tReport = useTranslations('cycles.report');
  const { data: report, isLoading } = useCycleReportQuery(cycle.id);
  if (isLoading) return <Skeleton className="h-[180px] w-full" />;
  if (!report) {
    return <WidgetEmpty>{tReport('loadFailed')}</WidgetEmpty>;
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <CycleWidgetCaption cycle={cycle} />
      {report.summary.scope.issues === 0 ? (
        <WidgetEmpty>{t('cycleEmpty')}</WidgetEmpty>
      ) : (
        children(report)
      )}
    </div>
  );
}
