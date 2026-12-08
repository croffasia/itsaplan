'use client';

import { useMemo } from 'react';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useShell } from '@/context/shellContext';
import { applyFilters } from '@/utils/filters';
import { defaultsFromFilters } from '@/utils/project';
import { CYCLE_BOARD_STORE_KEY } from '@/utils/cycleBoard';
import { useInitiativeOptionsQuery } from '@/services/initiatives.service';
import { countIssuesByColumn } from '@/features/work-items/utils/wipLimit';
import { useLocalBoardSettings } from '@/hooks/useLocalBoardSettings';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import FilterBar from '@/components/layout/FilterBar';
import DisplayPopover from '@/components/layout/DisplayPopover';
import BoardLayout from '@/features/work-items/components/BoardLayout';
import CycleIssuesSidebar from './CycleIssuesSidebar';

// The cycle's issues rendered as the work items board (kanban/table/timeline/
// calendar) with filters and display settings, but no saved views. The board is fed
// a project whose issues are just this cycle's, so drag/edit still hit the real
// issues and the live board refresh keeps it current. On a finished cycle a new
// issue is created without one: nothing is planned into a cycle that has ended. The
// board opens as a table, drawn as a compact list, with the cycle's details and report
// in a sidebar on its right. Below `lg` the sidebar follows the board and the page
// scrolls.
export default function CycleIssuesBoard({ cycle }: { cycle: Cycle }) {
  const { project, customFields, onOpenIssue, onAddIssue } = useShell();
  const cycleId = cycle.id;
  const features = useProjectFeatures();
  const board = useLocalBoardSettings(
    CYCLE_BOARD_STORE_KEY,
    cycleId,
    features,
    project ? customFields : null,
    'table',
  );
  const initiativeOptions = useInitiativeOptionsQuery(project?.project.ref ?? null).data ?? [];

  const viewProject = useMemo(() => {
    if (!project) return null;
    const issues = project.issues.filter((i) => i.cycle?.id === cycleId);
    return { ...project, issues: applyFilters(issues, board.filters, project) };
  }, [project, cycleId, board.filters]);

  if (!project || !viewProject) return null;

  const newIssueDefaults = {
    ...defaultsFromFilters(board.filters, {
      cycles: project.plannedCycles,
      initiatives: initiativeOptions,
    }),
    ...(cycle.status === 'completed' ? {} : { cycleId }),
  };
  const viewProps = {
    project: viewProject,
    filters: board.filters,
    // Counted across the whole project, not just this cycle: the limit belongs to
    // the column, and its other issues occupy it just the same.
    columnCounts: countIssuesByColumn(project.issues),
    customFields,
    settings: board.settings,
    onSettingsChange: board.changeSettings,
    onOpenIssue,
    onAddIssue: (defaults: Parameters<typeof onAddIssue>[0]) =>
      onAddIssue({ ...newIssueDefaults, ...defaults }),
    newIssueDefaults,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <div className="flex h-[70svh] min-w-0 shrink-0 flex-col lg:h-auto lg:flex-1">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <FilterBar
            filters={board.filters}
            onChange={board.changeFilters}
            project={project}
            customFields={customFields}
          />
          <DisplayPopover
            view={board.view}
            onViewChange={board.changeView}
            settings={board.settings}
            onSettingsChange={board.changeSettings}
            customFields={customFields}
            issueTypes={project.issueTypes}
          />
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <BoardLayout
            {...viewProps}
            view={board.view}
            widthScope="cycles"
            allIssues={project.issues}
            compactTable
          />
        </div>
      </div>
      <CycleIssuesSidebar
        cycle={cycle}
        project={project}
        filters={board.filters}
        onFiltersChange={board.changeFilters}
      />
    </div>
  );
}
