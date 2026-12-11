import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBoardIssuesQuery,
  useProjectQuery,
  useProjectsQuery,
} from '@/services/projects.service';
import { useViewsQuery } from '@/services/views.service';
import { useBoardsQuery, useUpdateBoard } from '@/services/boards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useCycleOptionsQuery } from '@/services/cycles.service';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters } from '@/utils/filters';
import { withoutShownSubtasks } from '@/utils/subtasks';
import { boardPath, boardsPath, viewPath } from '@/utils/paths';
import { BOARD_SETTINGS } from '@/utils/viewSettings';
import { usePermissions } from '@/hooks/usePermissions';
import { useViewEditor } from '@/hooks/useViewEditor';
import { useMergedProject } from '@/hooks/useMergedProject';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

function errorMessage(error: unknown): string | null {
  if (!error) return null;
  return error instanceof Error ? error.message : String(error);
}

// The same empty list on every render: the editor's field effect runs when it changes.
const NO_FIELDS: never[] = [];

// The project state behind the Shell: the project list, the composed project, the
// saved views and the view editor, plus the load/error flags the Shell renders
// from. Kept out of the Shell so it stays a composition of chrome and overlays. On a
// board (`boardId`) the project is its projects merged, and the editor's tabs are the
// workspace's boards. A board of another workspace opens under that workspace.
export function useShellProject(
  projectKey: string | null,
  activeViewId: number | null,
  boardId: number | null,
) {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const workspaces = useWorkspacesQuery().data;

  const projectsQuery = useProjectsQuery();
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  // The board loads as two queries: the scaffold (columns/types/labels/fields/
  // viewer) and the issues. They are composed into one project object here so every
  // child reads project.issues as before.
  const projectQuery = useProjectQuery(projectKey);
  const boardIssuesQuery = useBoardIssuesQuery(projectKey);
  const scaffold = projectQuery.data ?? null;
  // The cycle options join the composite so grouping by cycle can lay out a lane
  // per cycle a board plans into, not only per cycle an issue is already in. The
  // whole list is not loaded: it grows with every finished cycle, and a finished
  // one only needs a lane while its issues name it.
  const cyclesQuery = useCycleOptionsQuery(scaffold?.project.cyclesEnabled ? projectKey : null);
  const boardsQuery = useBoardsQuery(boardId != null);
  const workspaceId = workspaces?.find((workspace) => workspace.slug === ws)?.id;
  const boards = useMemo(
    () => (boardsQuery.data ?? []).filter((b) => b.workspaceId === workspaceId),
    [boardsQuery.data, workspaceId],
  );
  const routedBoard =
    boardId != null ? (boardsQuery.data?.find((b) => b.id === boardId) ?? null) : null;
  const board = routedBoard?.workspaceId === workspaceId ? routedBoard : null;
  const merged = useMergedProject(board, projects);
  const boardWorkspace =
    routedBoard && !board
      ? workspaces?.find((workspace) => workspace.id === routedBoard.workspaceId)
      : undefined;
  // An address naming a board the caller does not see (deleted, or someone else's private
  // board) goes to the boards page once a fetch has answered: the list may predate a board
  // just made.
  const missingBoard =
    boardId != null && boardsQuery.data !== undefined && !boardsQuery.isFetching && !routedBoard;
  useEffect(() => {
    if (boardWorkspace && boardId != null) router.replace(boardPath(boardWorkspace.slug, boardId));
    else if (missingBoard) router.replace(boardsPath(ws));
  }, [boardWorkspace, boardId, missingBoard, ws, router]);
  const updateBoard = useUpdateBoard();

  const single = useMemo(
    () =>
      scaffold
        ? {
            ...scaffold,
            issues: boardIssuesQuery.data?.issues ?? [],
            plannedCycles: cyclesQuery.data ?? [],
          }
        : null,
    [scaffold, boardIssuesQuery.data, cyclesQuery.data],
  );
  const project: ProjectDetail | null = boardId != null ? merged.project : single;

  const viewsQuery = useViewsQuery(projectKey);
  const views = useMemo(() => viewsQuery.data ?? [], [viewsQuery.data]);

  // Saved-views, layout, display and filter editing for the current project. The
  // active view is the route param; selecting a view navigates.
  const { can, isMember } = usePermissions(project);
  const viewEditor = useViewEditor(
    projectKey,
    views,
    activeViewId,
    (id) => projectKey && router.push(viewPath(ws, projectKey, id)),
    isMember && can('views', 'read'),
    scaffold?.customFields ?? null,
  );
  // A board keeps no custom field, so the merged project's empty list is known at once.
  const boardEditor = useViewEditor(
    'boards',
    boards,
    boardId,
    (id) => id != null && router.push(boardPath(ws, id)),
    false,
    NO_FIELDS,
    (id, patch) => updateBoard.mutateAsync({ id, patch }),
    BOARD_SETTINGS,
  );
  const editor = boardId != null ? boardEditor : viewEditor;

  // An address naming a view the caller cannot see (deleted, or someone else's
  // private view) falls back to All instead of waiting for it, once a fetch started
  // after the address arrived has answered, or failed: the cached list may predate a
  // view just made.
  const missingView =
    activeViewId != null &&
    viewsQuery.data !== undefined &&
    !viewsQuery.isFetching &&
    !views.some((v) => v.id === activeViewId);
  const [checked, setChecked] = useState<{ viewId: number; at: number } | null>(null);
  const { refetch: refetchViews, dataUpdatedAt, errorUpdatedAt } = viewsQuery;
  const viewsUpdatedAt = Math.max(dataUpdatedAt, errorUpdatedAt);
  useEffect(() => {
    if (!missingView || !projectKey || activeViewId == null) return;
    if (checked?.viewId !== activeViewId) {
      setChecked({ viewId: activeViewId, at: Date.now() });
      void refetchViews();
    } else if (viewsUpdatedAt >= checked.at) {
      router.replace(viewPath(ws, projectKey, null));
    }
  }, [missingView, projectKey, activeViewId, checked, refetchViews, viewsUpdatedAt, ws, router]);

  // The project with the active filters applied to its issues: the active view's
  // own conditions plus any ad-hoc ones. Subtasks are then left out of every
  // layout's own rows — they are rendered under their parent instead — while the
  // unfiltered project keeps them for those sub-rows to read — unless the display
  // asks for them separately, or the Subtasks section is off and nothing renders
  // the hierarchy.
  const separateSubtasks = editor.settings.separateSubtasks;
  const filteredProject = useMemo(() => {
    if (!project) return null;
    const filtered = applyFilters(project.issues, editor.effectiveFilters, project);
    const hideSubtaskRows = project.project.subtasksEnabled && !separateSubtasks;
    return { ...project, issues: hideSubtaskRows ? withoutShownSubtasks(filtered) : filtered };
  }, [project, editor.effectiveFilters, separateSubtasks]);

  // Every custom field of the project comes with the board payload; consumers
  // filter by issueTypeId locally.
  const customFields = useMemo(() => project?.customFields ?? [], [project]);

  // Gates the create-issue keyboard shortcut; the header and command palette gate their
  // own controls via usePermissions.
  const canCreateIssue = can('work_items', 'create');

  // The scaffold is the membership check; the issues and the views carry their own
  // resource. A 403 on one of those is a role that does not grant it, not a project
  // out of reach, so it is dropped here and the pages the role does grant still open.
  const failure = projectQuery.error ?? projectQuery.failureReason;
  const roleDenied = (e: unknown) => (e instanceof ApiError && e.status === 403 ? null : e);
  const error =
    (boardId != null ? merged.error : null) ??
    projectsQuery.error ??
    projectQuery.error ??
    roleDenied(boardIssuesQuery.error) ??
    roleDenied(viewsQuery.error);

  return {
    projects,
    projectsLoaded: projectsQuery.data != null,
    project,
    filteredProject,
    views,
    viewsFailed: viewsQuery.isError,
    editor,
    customFields,
    canCreateIssue,
    errorMsg: errorMessage(error),
    // A 403 on the scaffold means the session is valid but the user is not a member
    // of this project. Shown as an access message instead of the generic error banner
    // (and never as a login bounce — the proxy owns the no-session case).
    forbidden: projectQuery.error instanceof ApiError && projectQuery.error.status === 403,
    // Read from the first failure, before the retry ends: the project list leaves a locked
    // workspace's projects out, and the route sync waits for this answer before it leaves.
    locked: failure instanceof ApiError && failure.code === 'WORKSPACE_LOCKED',
    projectAnswered: projectQuery.data !== undefined || failure != null,
    emptyBoardId: boardId != null && merged.empty ? boardId : null,
  };
}
