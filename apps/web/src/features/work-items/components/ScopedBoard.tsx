'use client';

import { useMemo, type ReactNode } from 'react';
import { useFilterDay } from '@/hooks/useFilterDay';
import { useShell } from '@/context/shellContext';
import { applyFilters } from '@/utils/filters';
import { defaultsFromFilters, statusColumns, type NewIssueDefaults } from '@/utils/project';
import { useInitiativeOptionsQuery } from '@/services/initiatives.service';
import { useLocalBoardSettings } from '@/hooks/useLocalBoardSettings';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import FilterBar from '@/components/layout/FilterBar';
import DisplayPopover from '@/components/layout/DisplayPopover';
import { countIssuesByColumn } from '../utils/wipLimit';
import BoardLayout from './BoardLayout';

// The Shell's board narrowed to the issues of one cycle or one initiative, with filters and
// display settings but no saved views. The project may be several merged, as on a board in Home.
// Its display and filters are kept in localStorage under `storeKey`, per scope. `actions` go in
// the toolbar before the Display menu.
export default function ScopedBoard({
  storeKey,
  scope,
  defaults,
  widthScope,
  actions,
}: {
  storeKey: string;
  scope: { field: 'cycle' | 'initiative'; id: number };
  // What a new issue gets on top of the values the filters set.
  defaults: NewIssueDefaults;
  widthScope: string;
  actions?: ReactNode;
}) {
  const { project, customFields, onOpenIssue, onAddIssue } = useShell();
  const features = useProjectFeatures();
  const board = useLocalBoardSettings(storeKey, scope.id, features, project ? customFields : null);
  // A merged project names none of its projects.
  const initiativeOptions =
    useInitiativeOptionsQuery(project && !project.merged ? project.project.ref : null).data ?? [];

  const { field, id } = scope;
  const today = useFilterDay(board.filters);
  const viewProject = useMemo(() => {
    if (!project) return null;
    const issues = project.issues.filter((issue) => issue[field]?.id === id);
    return { ...project, issues: applyFilters(issues, board.filters, project, today?.day) };
  }, [project, field, id, board.filters, today]);
  // Across the board's projects: a column's limit counts the issues outside this scope too.
  const columnCounts = useMemo(() => countIssuesByColumn(project?.issues ?? []), [project?.issues]);
  const displayColumns = useMemo(
    () => (project?.columns ? statusColumns(project).map(([c]) => c) : []),
    [project],
  );

  if (!project || !viewProject) return null;

  const newIssueDefaults = {
    ...defaultsFromFilters(board.filters, {
      cycles: project.plannedCycles,
      initiatives: initiativeOptions,
    }),
    ...defaults,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-divider px-3 py-2">
        <FilterBar
          filters={board.filters}
          onChange={board.changeFilters}
          project={project}
          customFields={customFields}
        />
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          <DisplayPopover
            view={board.view}
            onViewChange={board.changeView}
            settings={board.settings}
            onSettingsChange={board.changeSettings}
            columns={displayColumns}
            customFields={customFields}
            issueTypes={project.issueTypes}
          />
        </div>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <BoardLayout
          project={viewProject}
          filters={board.filters}
          columnCounts={columnCounts}
          customFields={customFields}
          settings={board.settings}
          onSettingsChange={board.changeSettings}
          onOpenIssue={onOpenIssue}
          onAddIssue={(more) => onAddIssue({ ...newIssueDefaults, ...more })}
          newIssueDefaults={newIssueDefaults}
          view={board.view}
          widthScope={widthScope}
          allIssues={project.issues}
          scoped
          completedCycle={field === 'cycle' && defaults.cycleId == null}
        />
      </div>
    </div>
  );
}
