'use client';

import { useTranslations } from 'next-intl';
import { useCycleReportSections } from '@/cloud';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { CycleReportSection } from '@/utils/cycleReportSections';
import { showsPoints } from '@/utils/cycleReport';
import { useCycleReportQuery } from '@/services/cycles.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import CycleBurnup from '@/components/common/cycle-report/CycleBurnup';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
import CycleBreakdown from '@/components/common/cycle-report/CycleBreakdown';
import CycleProgressStats from './CycleProgressStats';
import CycleMovedIssues from './CycleMovedIssues';
import CycleAddedIssues from './CycleAddedIssues';

const CORE_SECTIONS: CycleReportSection[] = [
  { id: 'burnup', column: 'main', Component: CycleBurnup },
  { id: 'time-in-columns', column: 'main', Component: CycleTimeInColumns },
  { id: 'moved', column: 'main', Component: CycleMovedIssues },
  { id: 'added', column: 'main', Component: CycleAddedIssues },
  { id: 'people', column: 'side', Component: CycleBreakdown },
];

// The cycle's Progress tab: the figures across the top, then its sections in two
// columns. A finished cycle's tab is its summary; an upcoming one has nothing to show.
export default function CycleProgress({
  project,
  cycle,
}: {
  project: ProjectDetail;
  cycle: Cycle;
}) {
  const t = useTranslations('cycles.report');
  const sections = useCycleReportSections(CORE_SECTIONS);
  const upcoming = cycle.status === 'upcoming';
  const query = useCycleReportQuery(cycle.id, !upcoming);

  if (upcoming) {
    return <EmptyState title={t('upcomingTitle')} description={t('upcomingDescription')} />;
  }
  const report = query.data;
  if (!report) {
    return query.isLoading ? (
      <PageSkeleton className="mx-0 max-w-none px-8 py-8" />
    ) : (
      <p className="px-8 py-8 text-sm text-muted-foreground">{t('loadFailed')}</p>
    );
  }

  const props = { project, cycle, report };
  const column = (name: CycleReportSection['column']) =>
    sections
      .filter((section) => section.column === name)
      .map(({ id, Component }) => <Component key={id} {...props} />);

  return (
    <div>
      <CycleProgressStats cycle={cycle} report={report} points={showsPoints(project, report)} />
      <div className="flex flex-wrap gap-12 p-8">
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-10">{column('main')}</div>
        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-10">{column('side')}</aside>
      </div>
    </div>
  );
}
