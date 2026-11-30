import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBoardIssuesQuery,
  useProjectQuery,
  useProjectsQuery,
} from '@/services/projects.service';
import { useViewsQuery } from '@/services/views.service';
import { useCycleOptionsQuery } from '@/services/cycles.service';
import { ApiError } from '@/lib/api/core/client';
import { applyFilters } from '@/utils/filters';
import { withoutShownSubtasks } from '@/utils/subtasks';
import { viewPath } from '@/utils/paths';
import { useMergedProject } from '@/hooks/useMergedProject';
import { usePermissions } from '@/hooks/usePermissions';
import { useViewEditor } from '@/hooks/useViewEditor';
import type { Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardField } from '@/utils/boardFields';
import type { MergedScope } from '@/utils/mergedProjects';

// The work items of All projects: every project of the scope on one board.
interface BoardScope extends MergedScope {
  projects: Project[];
}

const NO_FIELDS: BoardField[] = [];

function errorMessage(error: unknown): string | null {
  if (!error) return null;
  return error instanceof Error ? error.message : String(error);
}

// The project state behind the Shell: the project list, the composed project, the
// saved views and the view editor, plus the load/error flags the Shell renders
// from. Kept out of the Shell so it stays a composition of chrome and overlays.
// With `board` it composes the merged board of All projects instead, which has no
// saved views.
export function useShellProject(
  projectKey: string | null,
  activeViewId: number | null,
  board: BoardScope | null,
) {
  const router = useRouter();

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
  const merged = useMergedProject(board?.projects ?? null, {
    key: board?.key ?? '',
    name: board?.name ?? '',
    fields: board?.fields ?? NO_FIELDS,
  });
  const project: ProjectDetail | null = board ? merged.project : single;

  const viewsQuery = useViewsQuery(projectKey);
  const views = useMemo(() => viewsQuery.data ?? [], [viewsQuery.data]);

  // Saved-views, layout, display and filter editing for the current project. The
  // active view is the route param; selecting a view navigates.
  const { can, isMember } = usePermissions(project);
  const editor = useViewEditor(
    board ? board.key : projectKey,
    board ? [] : views,
    board ? null : activeViewId,
    (id) => projectKey && router.push(viewPath(projectKey, id)),
    !board && isMember && can('views', 'read'),
    project?.customFields ?? null,
    board != null,
  );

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
      router.replace(viewPath(projectKey, null));
    }
  }, [missingView, projectKey, activeViewId, checked, refetchViews, viewsUpdatedAt, router]);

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
  const roleDenied = (e: unknown) => (e instanceof ApiError && e.status === 403 ? null : e);
  const error =
    projectsQuery.error ??
    merged.error ??
    projectQuery.error ??
    roleDenied(boardIssuesQuery.error) ??
    roleDenied(viewsQuery.error);

  return {
    projects,
    projectsLoaded: projectsQuery.data != null,
    // The merged board has loaded and holds no project whose issues the person reads.
    boardEmpty: board != null && merged.loaded && !merged.project,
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
  };
}
