import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Project } from '@/lib/api/endpoints/projects';
import { projectPath, splitProjectRef, workspaceRootPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import {
  useAccountPreferencesQuery,
  useUpdateAccountPreferences,
} from '@/services/preferences.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';

// Keeps the routed project and the account in step: it redirects away from a project that no
// longer exists, moves a path that names the team by its id or its previous slug to the team's
// slug and one under another workspace to the project's own, and stores the open project so the
// index route reopens it after the next sign-in, on any device, when the start page is a project
// page. The home page names no project, so it is not redirected.
// `projectsLoaded` tells an empty list apart from a list that has not arrived yet.
export function useProjectRouteSync({
  home,
  projects,
  projectsLoaded,
  projectKey,
  routedAnswered,
  routedLocked,
}: {
  home: boolean;
  projects: Project[];
  projectsLoaded: boolean;
  projectKey: string | null;
  routedAnswered: boolean;
  routedLocked: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  // Until the workspaces are read, the first segment may be a legacy team path's, which
  // WorkspaceRoute sends on.
  const workspacesLoaded = useWorkspacesQuery().data !== undefined;
  const teams = useTeamsQuery().data;
  const prefsQuery = useAccountPreferencesQuery();
  const { mutate: saveLastProject, isPending: savingPrefs } = useUpdateAccountPreferences();

  // Redirect to a valid project if the routed one does not exist (a stale link or
  // a deleted project), preferring the first.
  useEffect(() => {
    if (home || !projectsLoaded || !workspacesLoaded || !teams) return;
    const { teamRef, key } = splitProjectRef(projectKey ?? '');
    const renamedTeam = teams.find((team) => team.previousSlug === teamRef);
    const routed =
      projects.find((p) => p.ref === projectKey) ??
      projects.find((p) => `${p.teamId}.${p.key}` === projectKey) ??
      projects.find((p) => p.teamId === renamedTeam?.id && p.key === key);
    if (routed) {
      if (routed.ref !== projectKey || routed.workspaceSlug !== ws) {
        const rest = pathname.split('/').slice(3).join('/');
        router.replace(
          `${workspaceRootPath(routed.workspaceSlug)}/${encodeURIComponent(routed.teamRef)}/${rest}`,
        );
      }
      return;
    }
    // The list leaves out the projects of a locked workspace, whose address shows the lock.
    if (projectKey && (!routedAnswered || routedLocked)) return;
    const first = projects.find((project) => !project.isHidden);
    if (first) router.replace(projectPath(first.workspaceSlug, first.ref));
    else if (projects.length > 0) router.replace('/');
  }, [
    home,
    projectsLoaded,
    workspacesLoaded,
    teams,
    projects,
    projectKey,
    routedAnswered,
    routedLocked,
    pathname,
    ws,
    router,
  ]);

  // Written only when it differs from what is stored. A failed save rolls the
  // cache back, which would satisfy the condition again, so the attempted id is
  // kept and not retried.
  const savedLastProjectId = prefsQuery.data?.lastProjectId ?? null;
  const openProjectId = projects.find((p) => p.ref === projectKey)?.id ?? null;
  const failedLastProjectId = useRef<number | null>(null);
  useEffect(() => {
    if (prefsQuery.data == null || openProjectId == null) return;
    if (openProjectId === savedLastProjectId || savingPrefs) return;
    if (openProjectId === failedLastProjectId.current) return;
    saveLastProject(
      { lastProjectId: openProjectId },
      { onError: () => (failedLastProjectId.current = openProjectId) },
    );
  }, [prefsQuery.data, openProjectId, savedLastProjectId, savingPrefs, saveLastProject]);
}
