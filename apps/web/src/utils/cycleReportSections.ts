import type { ComponentType } from 'react';
import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

export interface CycleReportSectionProps {
  project: ProjectDetail;
  cycle: Cycle;
  report: CycleReport;
}

// One block of a cycle's Progress tab, under the figures: `main` sections stack in the
// wide column, `side` ones beside it, each in list order. The hosted build adds its own
// through useCycleReportSections in `@/cloud`.
export interface CycleReportSection {
  id: string;
  column: 'main' | 'side';
  Component: ComponentType<CycleReportSectionProps>;
}
