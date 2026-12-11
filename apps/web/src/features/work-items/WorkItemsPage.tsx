'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useBoardsQuery } from '@/services/boards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { buildGroups, groupIssues } from '@/utils/project';
import { countIssuesByColumn } from './utils/wipLimit';
import {
  restoreHiddenSections,
  withoutHiddenSections,
  type ViewSettings,
} from '@/utils/viewSettings';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import ViewTabs from '@/components/layout/ViewTabs';
import ViewIconPicker from '@/components/layout/ViewIconPicker';
import FilterBar from '@/components/layout/FilterBar';
import FilterMenuButton from '@/components/layout/FilterMenuButton';
import DisplayPopover from '@/components/layout/DisplayPopover';
import { IssueLinksProvider } from './context/useIssueLinks';
import { SubtasksProvider } from './context/useSubtasks';
import { MoveToProjectProvider } from './context/useMoveToProject';
import KanbanBoard from './components/kanban/KanbanBoard';
import TableView from './components/table/TableView';
import TimelineView from './components/timeline/TimelineView';
import CalendarView from './components/calendar/CalendarView';
import { WorkItemsEmpty } from './components/shared/WorkItemsEmpty';
import { WorkItemsLiveRefresh } from './components/shared/WorkItemsLiveRefresh';
import BoardEmpty from './components/boards/BoardEmpty';
import BoardTabs from './components/boards/BoardTabs';
import { canManageBoard } from './utils/boards';

interface TimelineCollapseState {
  scope: string;
  groups: Set<string>;
}

// The work items page (the index and /view/:viewId child routes of the Shell, and a board
// in Home › Boards). It renders the saved-view or board tabs, the inline edit bar and the
// selected layout; the project data and the view editor come from the Shell through React
// context. A board's project is the merge of its projects (`project.merged`).
export default function WorkItemsPage() {
  const t = useTranslations('workItems');
  const tViews = useTranslations('views');
  const tCommon = useTranslations('common');
  const {
    project,
    filteredProject,
    views,
    editor,
    customFields,
    onOpenIssue,
    onAddIssue,
    newIssueDefaults,
    emptyBoardId,
  } = useShell();
  const { can, isMember } = usePermissions();
  const groupLabels = useGroupLabels();
  const features = useProjectFeatures();
  const [timelineCollapseState, setTimelineCollapseState] = useState<TimelineCollapseState>({
    scope: '',
    groups: new Set(),
  });

  const projectKey = project?.project.ref ?? '';
  const boardId = project?.merged ? -project.project.id : null;
  const board = useBoardsQuery(boardId != null).data?.find((b) => b.id === boardId);
  const workspaces = useWorkspacesQuery().data ?? [];
  useDocumentTitle(board?.name ?? null);

  // With an optional section off, its property and grouping are left out of what
  // the layouts and the Display panel work with, and put back on the way out so the
  // stored display keeps them for when the section is on again. Memoized: the
  // layouts memoize their cards, and a new properties list renders every card again.
  const settings = useMemo(
    () => withoutHiddenSections(editor.settings, features),
    [editor.settings, features],
  );

  // From the unfiltered project, so a column's WIP limit is measured against every
  // issue in it rather than the ones the active filters leave on screen.
  const columnCounts = useMemo(() => countIssuesByColumn(project?.issues ?? []), [project?.issues]);

  if (!project || !filteredProject) {
    return emptyBoardId != null ? (
      <BoardEmpty boardId={emptyBoardId} onEdit={editor.beginEditView} />
    ) : null;
  }

  // Saving persists the view: a project's view is a views edit, a private view is its
  // owner's to save, and anyone may save a new one, private unless they may create the
  // project's views. Only a member of the project keeps private views. Filtering/display stay available to everyone (transient,
  // client-side); only persisting is gated.
  const canCreateProjectView = can('views', 'create');
  const canSaveView = board
    ? canManageBoard(board, workspaces)
    : !editor.activeView || editor.activeView.isPrivate || can('views', 'edit');

  const changeSettings = (next: ViewSettings) =>
    editor.changeSettings(restoreHiddenSections(next, editor.settings, features));

  const timelineGroups = buildGroups(
    filteredProject,
    settings.group,
    groupLabels,
    editor.effectiveFilters,
  );
  const timelineIssuesByGroup = groupIssues(timelineGroups, filteredProject.issues, settings.group);
  const visibleTimelineGroupKeys = timelineGroups
    .filter(
      (group) =>
        settings.showEmptyGroups || (timelineIssuesByGroup.get(group.key)?.length ?? 0) > 0,
    )
    .map((group) => group.key);
  const timelineCollapseScope = [
    projectKey,
    editor.activeViewId ?? 'all',
    settings.group,
    settings.subgroup,
    settings.showEmptyGroups,
    settings.timelineCollapseAll,
  ].join(':');
  const initialTimelineCollapsedGroups = settings.timelineCollapseAll
    ? new Set(visibleTimelineGroupKeys)
    : new Set<string>();
  const collapsedTimelineGroups =
    timelineCollapseState.scope === timelineCollapseScope
      ? timelineCollapseState.groups
      : initialTimelineCollapsedGroups;

  const toggleTimelineGroup = (groupKey: string) => {
    setTimelineCollapseState((current) => {
      const groups = new Set(
        current.scope === timelineCollapseScope ? current.groups : initialTimelineCollapsedGroups,
      );
      if (groups.has(groupKey)) groups.delete(groupKey);
      else groups.add(groupKey);
      return { scope: timelineCollapseScope, groups };
    });
  };

  const viewProps = {
    project: filteredProject,
    filters: editor.effectiveFilters,
    columnCounts,
    customFields,
    settings,
    onSettingsChange: changeSettings,
    onOpenIssue,
    onAddIssue,
    newIssueDefaults,
  };

  function renderView() {
    switch (editor.view) {
      case 'table':
        return (
          <TableView
            {...viewProps}
            widthScope={editor.activeViewId ? `view:${editor.activeViewId}` : 'all'}
          />
        );
      case 'timeline':
        if (viewProps.project.issues.length === 0) {
          return <WorkItemsEmpty filters={editor.effectiveFilters} />;
        }
        return (
          <TimelineView
            {...viewProps}
            collapsedGroups={collapsedTimelineGroups}
            onToggleGroup={toggleTimelineGroup}
            viewId={editor.activeViewId}
          />
        );
      case 'calendar':
        return <CalendarView {...viewProps} />;
      default:
        return <KanbanBoard {...viewProps} />;
    }
  }

  const displayProps = {
    view: editor.view,
    onViewChange: editor.changeView,
    settings,
    onSettingsChange: changeSettings,
    customFields,
    issueTypes: project.issueTypes,
  };

  const filterControl = (
    <FilterMenuButton
      filters={editor.filters}
      onChange={editor.changeFilters}
      project={project}
      customFields={customFields}
    />
  );
  const displayControl = <DisplayPopover {...displayProps} />;

  return (
    <>
      {(project.merged?.projects ?? [project]).map((p) => (
        <WorkItemsLiveRefresh key={p.project.id} project={p} />
      ))}
      {boardId != null ? (
        <BoardTabs
          activeBoardId={boardId}
          onEdit={editor.beginEditView}
          filterControl={filterControl}
          displayControl={displayControl}
        />
      ) : (
        <ViewTabs
          views={views}
          projectKey={project.project.ref}
          activeViewId={editor.activeViewId}
          onSelect={editor.selectView}
          onNewView={editor.beginNewView}
          onEdit={editor.beginEditView}
          onDelete={(v) => void editor.deleteView(v)}
          onDuplicate={(v) => editor.beginDuplicate(v, tViews('copyName', { name: v.name }))}
          onArrangeRow={editor.arrangeTabRow}
          onHide={(v) => void editor.hideView(v)}
          onShow={editor.showView}
          onResetRow={editor.resetTabRow}
          onPinProjectOrder={editor.pinProjectOrder}
          filterControl={filterControl}
          displayControl={displayControl}
        />
      )}

      {/* The filter row applies to the current screen only; it never writes to a
          view. The edit bar above it (icon picker + name input + Cancel/Save)
          appears only after Edit view or New view, and Save is the one write:
          it updates the active view or creates one from the live state. */}
      {(editor.editing || editor.showFilters) && (
        <div className="border-b">
          {editor.editing && (
            <div className="flex items-center gap-2 px-3 py-2">
              <ViewIconPicker icon={editor.draftIcon} onChange={editor.setDraftIcon} />
              <Input
                value={editor.draftName}
                placeholder={t('viewNamePlaceholder')}
                autoFocus
                onChange={(e) => editor.setDraftName(e.target.value)}
                onKeyDown={(e) =>
                  e.key === 'Enter' &&
                  (editor.activeView || editor.draftName.trim()) &&
                  void editor.saveEdits()
                }
                className="h-8 flex-1 border-0 bg-transparent px-1 text-sm font-medium shadow-none focus-visible:ring-0"
              />
              {/* A private view can be added to the project later; a project's view never
                  turns private. */}
              {!editor.activeView && canCreateProjectView && isMember && can('views', 'read') && (
                <label
                  className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground"
                  title={tViews('privateHint')}
                >
                  <Checkbox
                    checked={editor.draftPrivate}
                    onCheckedChange={(value) => editor.setDraftPrivate(value === true)}
                  />
                  {tViews('private')}
                </label>
              )}
              <Button variant="ghost" size="sm" onClick={editor.cancelEdits}>
                {tCommon('cancel')}
              </Button>
              {canSaveView && (
                <Button
                  size="sm"
                  disabled={!editor.activeView && !editor.draftName.trim()}
                  onClick={() => void editor.saveEdits()}
                >
                  {tCommon('save')}
                </Button>
              )}
            </div>
          )}
          <div className={cn('px-3 pb-2', editor.editing ? '' : 'pt-2')}>
            <FilterBar
              filters={editor.filters}
              onChange={editor.changeFilters}
              project={project}
              customFields={customFields}
            />
          </div>
        </div>
      )}

      <div className="relative flex-1 overflow-hidden">
        <IssueLinksProvider
          issues={project.issues}
          columns={project.columns}
          enabled={settings.showLinks}
        >
          <SubtasksProvider
            issues={project.issues}
            enabled={settings.showSubtasks}
            collapsed={settings.collapseSubtasks}
            hideClosed={settings.subtaskFilter === 'open'}
          >
            <MoveToProjectProvider project={project} filters={editor.effectiveFilters}>
              {renderView()}
            </MoveToProjectProvider>
          </SubtasksProvider>
        </IssueLinksProvider>
      </div>
    </>
  );
}
