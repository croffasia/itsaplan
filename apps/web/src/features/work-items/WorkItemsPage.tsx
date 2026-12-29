'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useStableCallback } from '@/hooks/useStableCallback';
import { useBoardsQuery } from '@/services/boards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { canManageSources } from '@/utils/projectSources';
import { statusColumns } from '@/utils/project';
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
import WorkItemsNoAccess from '@/components/common/page/WorkItemsNoAccess';
import ViewTabs from '@/components/layout/ViewTabs';
import ViewIconPicker from '@/components/layout/ViewIconPicker';
import FilterBar from '@/components/layout/FilterBar';
import FilterMenuButton from '@/components/layout/FilterMenuButton';
import DisplayPopover from '@/components/layout/DisplayPopover';
import BoardLayout from './components/BoardLayout';
import BoardEmpty from './components/boards/BoardEmpty';
import BoardTabs from './components/boards/BoardTabs';

// The work items page (the index and /view/:viewId child routes of the Shell, and a board
// in Home › Boards). It renders the saved-view or board tabs, the inline edit bar and the
// board; the project data and the view editor come from the Shell through React context. A
// board's project is the merge of its projects (`project.merged`).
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
    noProjects,
  } = useShell();
  const { boardId: routedBoardId } = useShellRoute();
  const { can, isMember } = usePermissions();
  const features = useProjectFeatures();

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
  const displayColumns = useMemo(
    () => (project?.columns ? statusColumns(project).map(([c]) => c) : []),
    [project],
  );

  const changeSettings = useStableCallback((next: ViewSettings) =>
    editor.changeSettings(restoreHiddenSections(next, editor.settings, features)),
  );

  if (!project || !filteredProject) {
    return noProjects && routedBoardId != null ? (
      <BoardEmpty boardId={routedBoardId} onEdit={editor.beginEditView} />
    ) : null;
  }

  if (!can('work_items', 'read')) return <WorkItemsNoAccess />;

  // Saving persists the view: a project's view is a views edit, a private view is its
  // owner's to save, and anyone may save a new one, private unless they may create the
  // project's views. Only a member of the project keeps private views. Filtering/display stay available to everyone (transient,
  // client-side); only persisting is gated.
  const canCreateProjectView = can('views', 'create');
  const canSaveView = board
    ? canManageSources(board, workspaces)
    : !editor.activeView || editor.activeView.isPrivate || can('views', 'edit');

  function saveView() {
    if (!canSaveView || editor.saving) return;
    // The mutation cache shows the error. Keep the draft available for another try.
    void editor.saveEdits().catch(() => {});
  }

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

  const displayProps = {
    view: editor.view,
    onViewChange: editor.changeView,
    settings,
    onSettingsChange: changeSettings,
    columns: displayColumns,
    customFields,
    issueTypes: project.issueTypes,
  };

  const filterButton = (
    <FilterMenuButton
      filters={editor.filters}
      onChange={editor.changeFilters}
      project={project}
      customFields={customFields}
    />
  );
  const filterControl = (
    <div className="contents" inert={editor.saving}>
      {filterButton}
    </div>
  );
  const displayControl = (
    <div className="contents" inert={editor.saving}>
      <DisplayPopover {...displayProps} />
    </div>
  );

  return (
    <>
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
        <div className="border-b" inert={editor.saving} aria-busy={editor.saving}>
          {editor.editing && (
            <div className="flex items-center gap-2 px-3 py-2">
              <ViewIconPicker icon={editor.draftIcon} onChange={editor.setDraftIcon} />
              <Input
                value={editor.draftName}
                placeholder={t('viewNamePlaceholder')}
                autoFocus
                onChange={(e) => editor.setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveView();
                }}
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
                  disabled={editor.saving || (!editor.activeView && !editor.draftName.trim())}
                  onClick={saveView}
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
        <BoardLayout
          {...viewProps}
          view={editor.view}
          widthScope={editor.activeViewId ? `view:${editor.activeViewId}` : 'all'}
          viewId={editor.activeViewId}
          allIssues={project.issues}
        />
      </div>
    </>
  );
}
