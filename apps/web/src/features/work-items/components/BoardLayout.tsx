import { useMemo } from 'react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { WorkItemsViewProps } from '@/utils/project';
import type { WorkItemsView } from '@/utils/viewTypes';
import { withoutShownSubtasks } from '@/utils/subtasks';
import { ImagePreviewsContext } from '../context/useImagePreview';
import { IssueLinksProvider } from '../context/useIssueLinks';
import { SubtasksProvider } from '../context/useSubtasks';
import { MoveToProjectProvider } from '../context/useMoveToProject';
import { DelegateWorkingProvider } from '../context/useDelegateWorking';
import { useTimelineCollapse } from '../hooks/useTimelineCollapse';
import KanbanBoard from './kanban/KanbanBoard';
import TableView from './table/TableView';
import TimelineView from './timeline/TimelineView';
import CalendarView from './calendar/CalendarView';
import { WorkItemsEmpty } from './shared/WorkItemsEmpty';
import { WorkItemsLiveRefresh } from './shared/WorkItemsLiveRefresh';

interface BoardLayoutProps extends WorkItemsViewProps {
  view: WorkItemsView;
  widthScope: string;
  // The saved view the board is open on. It scopes the timeline's label width and collapsed
  // groups; absent where there are no view tabs.
  viewId?: number | null;
  // The project's whole issue list, not just the scoped and filtered ones in
  // `project`: the link and subtask rows read it so a card shows every link and
  // subtask it has, wherever the other end sits.
  allIssues: BoardIssue[];
  completedCycle?: boolean;
}

// The board in its selected layout, with what its cards and rows read: relations, subtasks and
// the move a drop on another project asks for. It refetches each project it shows when that
// project's board changes, unless it is read-only. Every issue board renders it: the work items
// page, a board in Home, a cycle's and an initiative's issues, and the public share.
export default function BoardLayout({
  view,
  widthScope,
  viewId = null,
  allIssues,
  completedCycle,
  ...viewProps
}: BoardLayoutProps) {
  const { project, filters, settings, readOnly } = viewProps;
  const subtasksEnabled = project.project.subtasksEnabled;

  // Subtasks are rendered under their parent, so they are left out of the layouts'
  // own rows — unless the display asks for them separately, or the Subtasks section
  // is off and nothing renders the hierarchy.
  const byParent =
    view === 'kanban' && settings.group === 'status' && subtasksEnabled && settings.parentSwimlanes;
  const hideSubtaskRows = subtasksEnabled && !byParent && !settings.separateSubtasks;
  // Memoized apart from the other props: every card takes the project, and a new object
  // renders every card again.
  const layoutProject = useMemo(
    () =>
      hideSubtaskRows ? { ...project, issues: withoutShownSubtasks(project.issues) } : project,
    [project, hideSubtaskRows],
  );
  const layoutProps: WorkItemsViewProps = { ...viewProps, project: layoutProject };
  const timeline = useTimelineCollapse(layoutProject, filters, settings, viewId);

  function renderLayout() {
    switch (view) {
      case 'table':
        return <TableView {...layoutProps} widthScope={widthScope} />;
      case 'timeline':
        if (layoutProject.issues.length === 0) {
          return <WorkItemsEmpty filters={filters} readOnly={readOnly} scoped={viewProps.scoped} />;
        }
        return (
          <TimelineView
            {...layoutProps}
            collapsedGroups={timeline.collapsed}
            onToggleGroup={timeline.toggle}
            onToggleSubgroup={timeline.toggleSubgroup}
            viewId={viewId}
          />
        );
      case 'calendar':
        return <CalendarView {...layoutProps} />;
      default:
        return (
          <KanbanBoard
            {...layoutProps}
            parentIssues={byParent ? allIssues : undefined}
            completedCycle={completedCycle}
          />
        );
    }
  }

  return (
    <>
      {!readOnly &&
        (project.merged?.projects ?? [project]).map((p) => (
          <WorkItemsLiveRefresh key={p.project.id} project={p} />
        ))}
      <IssueLinksProvider issues={allIssues} columns={project.columns} enabled={settings.showLinks}>
        <SubtasksProvider
          issues={allIssues}
          enabled={subtasksEnabled && !byParent && settings.showSubtasks}
          collapsed={settings.collapseSubtasks}
          filter={settings.subtaskFilter}
        >
          <MoveToProjectProvider project={project} filters={filters}>
            <DelegateWorkingProvider enabled={!readOnly}>
              <ImagePreviewsContext.Provider value={settings.showImagePreviews}>
                {renderLayout()}
              </ImagePreviewsContext.Provider>
            </DelegateWorkingProvider>
          </MoveToProjectProvider>
        </SubtasksProvider>
      </IssueLinksProvider>
    </>
  );
}
