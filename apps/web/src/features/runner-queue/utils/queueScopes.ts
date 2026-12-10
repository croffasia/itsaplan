import type { RunnerQueuePageScope, RunnerQueueScope } from '@/lib/api/endpoints/runnerQueue';
import { runnerQueuePath, teamSectionPath, workspacePath } from '@/utils/paths';

export const projectQueueScope = (ws: string, projectRef: string): RunnerQueuePageScope => ({
  api: `/projects/${projectRef}`,
  path: runnerQueuePath(ws, projectRef),
});

export const teamQueueScope = (
  ws: string,
  team: { id: number; ref: string },
): RunnerQueuePageScope => ({
  api: `/teams/${team.id}`,
  path: teamSectionPath(ws, team.ref, 'queue'),
  acrossProjects: true,
});

export const workspaceQueueScope = (workspace: {
  id: number;
  slug: string;
}): RunnerQueuePageScope => ({
  api: `/workspaces/${workspace.id}`,
  path: workspacePath(workspace.slug, 'queue'),
  acrossProjects: true,
});

// The home page's queue: the projects where the caller may read agents, narrowed to the
// current workspace by the home page's scope (useRunnerQueueFilters).
export const callerQueueScope: RunnerQueueScope = {
  api: '',
  acrossProjects: true,
  acrossWorkspaces: true,
};
