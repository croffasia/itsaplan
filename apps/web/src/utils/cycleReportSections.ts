import type { ComponentType } from 'react';
import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

export interface CycleReportSectionProps {
  project: ProjectDetail;
  cycle: Cycle;
  report: CycleReport;
}

// One block of a cycle's report in the sidebar of its page: `main` sections come before
// the split by person or label, `side` ones after it, each in list order. The hosted build adds its own
// through useCycleReportSections in `@/cloud`.
export interface CycleReportSection {
  id: string;
  column: 'main' | 'side';
  Component: ComponentType<CycleReportSectionProps>;
}
