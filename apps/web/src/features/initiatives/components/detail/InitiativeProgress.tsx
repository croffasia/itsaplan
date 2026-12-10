'use client';

import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { initiativePath } from '@/utils/paths';
import { showsPoints } from '@/utils/cycleReport';
import { usePermissions } from '@/hooks/usePermissions';
import { useInitiativeReportQuery } from '@/services/initiatives.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
import ReportBreakdown from '@/components/common/cycle-report/ReportBreakdown';
import { INITIATIVE_BOARD_STORE_KEY } from '../../utils/board';
import InitiativeActivityFeed from './InitiativeActivityFeed';
import InitiativeBurnup from './InitiativeBurnup';
import InitiativeInProgress from './InitiativeInProgress';
import InitiativeProgressStats from './InitiativeProgressStats';
import InitiativeStateBreakdown from './InitiativeStateBreakdown';

// How the initiative is going, read from its report, beside the activity feed. The report reads
// the initiative's issues, so a role that may not read issues sees the feed alone.
export default function InitiativeProgress({
  initiative,
  project,
}: {
  initiative: Initiative;
  project: ProjectDetail;
}) {
  const t = useTranslations('initiatives');
  const tCycle = useTranslations('cycles.report');
  const projectKey = project.project.ref;
  const canReport = usePermissions().can('work_items', 'read');
  const query = useInitiativeReportQuery(initiative.id, canReport);
  const report = query.data;

  const activity = (
    <section>
      <CycleReportHeading>{t('activity')}</CycleReportHeading>
      <InitiativeActivityFeed initiativeId={initiative.id} projectKey={projectKey} />
    </section>
  );
  if (!canReport) return <div className="p-8">{activity}</div>;

  if (!report) {
    return query.isLoading ? (
      <PageSkeleton className="mx-0 max-w-none px-8 py-8" />
    ) : (
      <p className="px-8 py-8 text-sm text-muted-foreground">{tCycle('loadFailed')}</p>
    );
  }

  if (initiative.progress.total === 0) {
    return (
      <div className="flex flex-col gap-10 p-8">
        <EmptyState title={t('report.emptyTitle')} description={t('report.emptyDescription')} />
        {activity}
      </div>
    );
  }

  return (
    <>
      <InitiativeProgressStats report={report} points={showsPoints(project, report)} />
      <div className="flex flex-wrap gap-12 p-8">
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
              path: initiativePath(
                project.project.workspaceSlug,
                projectKey,
                initiative.id,
                'issues',
              ),
            }}
          />
          {activity}
        </aside>
      </div>
    </>
  );
}
