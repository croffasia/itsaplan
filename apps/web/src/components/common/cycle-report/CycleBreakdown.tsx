'use client';

import type { CycleReportSectionProps } from '@/utils/cycleReportSections';
import { cyclePath, homeCyclePath } from '@/utils/paths';
import { CYCLE_BOARD_STORE_KEY } from '@/utils/cycleBoard';
import ReportBreakdown from './ReportBreakdown';

// The cycle's scope split by assignee or by label; a row filters the cycle's Issues tab,
// under Home for a team cycle opened there.
export default function CycleBreakdown({
  project,
  cycle,
  report,
  hideHeading,
}: CycleReportSectionProps & { hideHeading?: boolean }) {
  return (
    <ReportBreakdown
      project={project}
      report={report}
      hideHeading={hideHeading}
      board={{
        storeKey: CYCLE_BOARD_STORE_KEY,
        id: cycle.id,
        path: project.merged
          ? homeCyclePath(project.project.workspaceSlug, cycle.id)
          : cyclePath(project.project.workspaceSlug, project.project.ref, cycle.id),
      }}
    />
  );
}
