import type { RunnerQueuePageScope, RunnerQueueScope } from '@/lib/api/endpoints/runnerQueue';
import { runnerQueuePath, teamSectionPath, workspacePath } from '@/utils/paths';

export const projectQueueScope = (projectRef: string): RunnerQueuePageScope => ({
  api: `/projects/${projectRef}`,
  path: runnerQueuePath(projectRef),
});

export const teamQueueScope = (team: { id: number; ref: string }): RunnerQueuePageScope => ({
  api: `/teams/${team.id}`,
  path: teamSectionPath(team.ref, 'queue'),
  acrossProjects: true,
});

export const workspaceQueueScope = (workspaceId: number): RunnerQueuePageScope => ({
  api: `/workspaces/${workspaceId}`,
  path: workspacePath(workspaceId, 'queue'),
  acrossProjects: true,
});

// The home page's queue: every project where the caller may read agents.
export const callerQueueScope: RunnerQueueScope = {
  api: '',
  acrossProjects: true,
  acrossWorkspaces: true,
};
