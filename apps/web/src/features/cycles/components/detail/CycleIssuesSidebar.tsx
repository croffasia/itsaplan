'use client';

import { useTranslations } from 'next-intl';
import { useCycleReportSections } from '@/cloud';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import type { CycleReportSection } from '@/utils/cycleReportSections';
import { useCycleReportQuery } from '@/services/cycles.service';
import { usePermissions } from '@/hooks/usePermissions';
import { Skeleton } from '@/components/ui/skeleton';
import CycleBurnup from '@/components/common/cycle-report/CycleBurnup';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
import CycleSidebarSummary from './CycleSidebarSummary';
import CycleSidebarBreakdown from './CycleSidebarBreakdown';
import CycleMovedIssues from './CycleMovedIssues';
import CycleAddedIssues from './CycleAddedIssues';

const CORE_SECTIONS: CycleReportSection[] = [
  { id: 'burnup', column: 'main', Component: CycleBurnup },
  { id: 'time-in-columns', column: 'side', Component: CycleTimeInColumns },
  { id: 'moved', column: 'side', Component: CycleMovedIssues },
  { id: 'added', column: 'side', Component: CycleAddedIssues },
];

// The cycle's details beside its issues: the goal, the figures, then the report's
// `main` sections, the split by person or label, which filters the board, and the
// `side` sections. The report reads the cycle's issues, so a role that may not read
// issues gets the figures only; an upcoming cycle has no report yet.
export default function CycleIssuesSidebar({
  cycle,
  project,
  filters,
  onFiltersChange,
}: {
  cycle: Cycle;
  project: ProjectDetail;
  filters: FilterSet;
  onFiltersChange: (filters: FilterSet) => void;
}) {
  const t = useTranslations('cycles');
  const sections = useCycleReportSections(CORE_SECTIONS);
  const canReport = usePermissions().can('work_items', 'read');
  const reported = canReport && cycle.status !== 'upcoming';
  const query = useCycleReportQuery(cycle.id, reported);
  const report = query.data;

  const column = (name: CycleReportSection['column']) =>
    report &&
    sections
      .filter((section) => section.column === name)
      .map(({ id, Component }) => (
        <Component key={id} project={project} cycle={cycle} report={report} />
      ));

  return (
    <aside className="flex w-full flex-col gap-8 overflow-y-auto bg-background p-6 lg:w-[420px] lg:shrink-0 lg:border-s">
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">{t('details')}</h2>
        {cycle.goal && (
          <p dir="auto" className="text-sm whitespace-pre-wrap text-muted-foreground">
            {cycle.goal}
          </p>
        )}
      </div>
      <CycleSidebarSummary cycle={cycle} report={report} />
      {reported && !report && query.isLoading && <Skeleton className="h-56 w-full" />}
      {reported && !report && query.isError && (
        <p className="text-sm text-muted-foreground">{t('report.loadFailed')}</p>
      )}
      {cycle.status === 'upcoming' && (
        <p className="text-sm text-muted-foreground">{t('report.upcomingDescription')}</p>
      )}
      {column('main')}
      {report && (
        <CycleSidebarBreakdown
          project={project}
          report={report}
          filters={filters}
          onFiltersChange={onFiltersChange}
        />
      )}
      {column('side')}
    </aside>
  );
}
