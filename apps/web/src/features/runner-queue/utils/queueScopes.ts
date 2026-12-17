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

// The queue under Home: the projects where the caller may read agents, narrowed to the teams and
// projects of the current workspace picked in it (useRunnerQueueFilters).
export const callerQueueScope: RunnerQueueScope = {
  api: '',
  acrossProjects: true,
  acrossWorkspaces: true,
};
