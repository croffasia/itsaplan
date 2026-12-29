import { useEffect, useMemo, useState } from 'react';
import { useFilterDay } from './useFilterDay';
import { useRouter } from 'next/navigation';
import { useProjectsQuery } from '@/services/projects.service';
import { useViewsQuery } from '@/services/views.service';
import { useBoardsQuery, useUpdateBoard } from '@/services/boards.service';
import { useHomeDashboardsQuery } from '@/services/homeDashboards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useInitiativeQuery } from '@/services/initiatives.service';
import { useCycleQuery } from '@/services/cycles.service';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters } from '@/utils/filters';
import { withLocalValues, withValueNames } from '@/utils/sameNameFilters';
import { boardPath, boardsPath, viewPath } from '@/utils/paths';
import { BOARD_SETTINGS } from '@/utils/viewSettings';
import { usePermissions } from '@/hooks/usePermissions';
import { useViewEditor } from '@/hooks/useViewEditor';
import { useMergedProject, type MergedSource } from '@/hooks/useMergedProject';
import { useProjectsWorkItems } from '@/hooks/useProjectsWorkItems';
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
// workspace's boards. A board of another workspace opens under that workspace. On an
// initiative under Home (`initiativeId`) it is the projects holding its issues, merged;
// on a cycle under Home (`cycleId`), the projects of its team or its own project; on a Home
// dashboard (`dashboardId`), the projects it counts.
export function useShellProject(
  projectKey: string | null,
  activeViewId: number | null,
  {
    boardId,
    initiativeId,
    cycleId,
    dashboardId,
  }: {
    boardId: number | null;
    initiativeId: number | null;
    cycleId: number | null;
    dashboardId: number | null;
  },
) {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const workspaces = useWorkspacesQuery().data;

  const projectsQuery = useProjectsQuery();
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  // The project loads through the same call as a board's projects, by its address: its setup,
  // its issues and the cycles it plans into. The cycle options let grouping by cycle lay out a
  // lane per cycle the project plans into, not only per cycle an issue is already in.
  const single = useProjectsWorkItems({ refs: projectKey ? [projectKey] : [] }, projectKey != null);
  const boardsQuery = useBoardsQuery(boardId != null);
  const workspaceId = workspaces?.find((workspace) => workspace.slug === ws)?.id;
  const boards = useMemo(
    () => (boardsQuery.data ?? []).filter((b) => b.workspaceId === workspaceId),
    [boardsQuery.data, workspaceId],
  );
  const routedBoard =
    boardId != null ? (boardsQuery.data?.find((b) => b.id === boardId) ?? null) : null;
  const board = routedBoard?.workspaceId === workspaceId ? routedBoard : null;
  const initiative = useInitiativeQuery(initiativeId).data;
  const initiativeSource = useMemo<MergedSource | null>(
    () =>
      initiative
        ? {
            id: initiative.id,
            key: `initiative-${initiative.id}`,
            name: initiative.title,
            teamIds: [],
            projectIds: initiative.projects.map((p) => p.id),
          }
        : null,
    [initiative],
  );
  // Built from the cycle's fields, not the cycle: a refetch of its progress keeps the source.
  const cycle = useCycleQuery(cycleId).data;
  const loadedCycleId = cycle?.id ?? null;
  const cycleName = cycle?.name ?? '';
  const cycleTeamId = cycle?.teamId ?? null;
  const cycleProjectId = cycle?.projectId ?? null;
  const cycleSource = useMemo<MergedSource | null>(
    () =>
      loadedCycleId != null
        ? {
            id: loadedCycleId,
            key: `cycle-${loadedCycleId}`,
            name: cycleName,
            teamIds: cycleTeamId != null ? [cycleTeamId] : [],
            projectIds: cycleProjectId != null ? [cycleProjectId] : [],
          }
        : null,
    [loadedCycleId, cycleName, cycleTeamId, cycleProjectId],
  );
  const dashboard = useHomeDashboardsQuery(dashboardId != null).data?.find(
    (d) => d.id === dashboardId && d.workspaceId === workspaceId,
  );
  const dashboardSource = useMemo<MergedSource | null>(
    () =>
      dashboard ? { ...dashboard, key: `dashboard-${dashboard.id}`, section: 'dashboards' } : null,
    [dashboard],
  );
  const mergedSource = board ?? initiativeSource ?? cycleSource ?? dashboardSource;
  const merged = useMergedProject(mergedSource, projects);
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

  const project: ProjectDetail | null = mergedSource
    ? merged.project
    : (single.projects?.[0] ?? null);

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
    single.projects?.[0]?.customFields ?? null,
  );
  // The open board's filters by the ids of the projects the person sees.
  const boardTabs = useMemo(
    () =>
      boards.map((b) =>
        b.id === boardId ? { ...b, filters: withLocalValues(b.filters, project) } : b,
      ),
    [boards, boardId, project],
  );
  // A board keeps no custom field, so the merged project's empty list is known at once.
  const boardEditor = useViewEditor(
    'boards',
    boardTabs,
    boardId,
    (id) => id != null && router.push(boardPath(ws, id)),
    false,
    NO_FIELDS,
    (id, patch) =>
      updateBoard.mutateAsync({
        id,
        patch: patch.filters
          ? { ...patch, filters: withValueNames(patch.filters, project) }
          : patch,
      }),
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

  const today = useFilterDay(editor.effectiveFilters);
  // The project with the active filters applied to its issues: the active view's
  // own conditions plus any ad-hoc ones.
  const filteredProject = useMemo(
    () =>
      project
        ? {
            ...project,
            issues: applyFilters(project.issues, editor.effectiveFilters, project, today?.day),
          }
        : null,
    [project, editor.effectiveFilters, today],
  );

  // Every custom field of the project comes with the board payload; consumers
  // filter by issueTypeId locally.
  const customFields = useMemo(() => project?.customFields ?? [], [project]);

  // Gates the create-issue keyboard shortcut; the header and command palette gate their
  // own controls via usePermissions.
  const canCreateIssue = can('work_items', 'create');

  // The load and the setup are the membership check; a refetch of the issues and the views
  // carries its own resource. A 403 on one of those is a role that does not grant it, not a
  // project out of reach, so it is dropped here and the pages the role does grant still open.
  const reachError = single.load.error ?? single.scaffoldError;
  const failure = reachError ?? single.load.failureReason;
  const roleDenied = (e: unknown) => (e instanceof ApiError && e.status === 403 ? null : e);
  const error =
    (mergedSource ? (merged.error ?? roleDenied(merged.issuesError)) : null) ??
    projectsQuery.error ??
    reachError ??
    roleDenied(single.issuesError) ??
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
    // A 403 on the load means the session is valid but the user is not a member
    // of this project. Shown as an access message instead of the generic error banner
    // (and never as a login bounce — the proxy owns the no-session case).
    forbidden: reachError instanceof ApiError && reachError.status === 403,
    // Read from the first failure, before the retry ends: the project list leaves a locked
    // workspace's projects out, and the route sync waits for this answer before it leaves.
    locked: failure instanceof ApiError && failure.code === 'WORKSPACE_LOCKED',
    projectAnswered: single.projects != null || failure != null,
    noProjects: mergedSource != null && projectsQuery.data != null && merged.empty,
  };
}
