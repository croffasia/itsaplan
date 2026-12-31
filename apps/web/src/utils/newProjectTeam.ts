import type { Team } from '@/lib/api/endpoints/teams';

// The team a new project goes in, from the teams whose owners or managers include the user: the
// current project's team when they rank so there, otherwise the first such team of the workspace
// the page is in. A team of another workspace would create the project there and move them to it.
export function newProjectTeamId(
  teams: Pick<Team, 'id' | 'role' | 'workspaceId'>[],
  workspaceId: number | undefined,
  currentTeamId: number | undefined,
): number | undefined {
  const managed = teams.filter(
    (team) => team.role !== 'member' && team.workspaceId === workspaceId,
  );
  return (managed.find((team) => team.id === currentTeamId) ?? managed[0])?.id;
}
