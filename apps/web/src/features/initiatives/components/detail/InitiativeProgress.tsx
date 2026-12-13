'use client';

import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { showsPoints } from '@/utils/cycleReport';
import { usePermissions } from '@/hooks/usePermissions';
import { useInitiativeReportQuery } from '@/services/initiatives.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
import ReportBreakdown from '@/components/common/cycle-report/ReportBreakdown';
import { INITIATIVE_BOARD_STORE_KEY } from '../../utils/board';
import { useInitiativeHref } from '../../hooks/useInitiativeHref';
import InitiativeActivityFeed from './InitiativeActivityFeed';
import InitiativeBurnup from './InitiativeBurnup';
import InitiativeInProgress from './InitiativeInProgress';
import InitiativeProgressStats from './InitiativeProgressStats';
import InitiativeStateBreakdown from './InitiativeStateBreakdown';

// How the initiative is going, read from its report, beside the activity feed. The report reads
// the initiative's issues, so a role that may not read issues sees the feed alone. For a global
// initiative `project` is the projects holding its issues, merged; null while they load, or when
// none of them is readable. Under Home (`home`) its board link stays there.
export default function InitiativeProgress({
  initiative,
  project,
  home,
}: {
  initiative: Initiative;
  project: ProjectDetail | null;
  home: boolean;
}) {
  const t = useTranslations('initiatives');
  const tCycle = useTranslations('cycles.report');
  const hrefOf = useInitiativeHref(home);
  const canReport = usePermissions().can('work_items', 'read');
  const query = useInitiativeReportQuery(initiative.id, canReport);
  const report = query.data;

  const activity = (
    <section>
      <CycleReportHeading>{t('activity')}</CycleReportHeading>
      <InitiativeActivityFeed initiativeId={initiative.id} />
    </section>
  );
  if (!canReport) return <div className="p-4 sm:p-6 lg:p-7">{activity}</div>;

  if (!report || !project) {
    return query.isLoading || !project ? (
      <PageSkeleton className="mx-0 max-w-none p-4 sm:p-6 lg:p-7" />
    ) : (
      <p className="p-4 text-sm text-muted-foreground sm:p-6 lg:p-7">{tCycle('loadFailed')}</p>
    );
  }

  if (initiative.progress.total === 0) {
    return (
      <div className="flex flex-col gap-10 p-4 sm:p-6 lg:p-7">
        <EmptyState title={t('report.emptyTitle')} description={t('report.emptyDescription')} />
        {activity}
      </div>
    );
  }

  return (
    <>
      <InitiativeProgressStats report={report} points={showsPoints(project, report)} />
      <div className="flex flex-wrap gap-12 p-4 sm:p-6 lg:p-7">
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-10">
          <InitiativeBurnup report={report} />
          <InitiativeStateBreakdown project={project} initiativeId={initiative.id} />
          <CycleTimeInColumns project={project} report={report} />
          <InitiativeInProgress project={project} initiativeId={initiative.id} />
        </div>
        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-10">
          <ReportBreakdown
            project={project}
            report={report}
            board={{
              storeKey: INITIATIVE_BOARD_STORE_KEY,
              id: initiative.id,
              path: hrefOf(initiative.id, 'issues'),
            }}
          />
          {activity}
        </aside>
      </div>
    </>
  );
}
