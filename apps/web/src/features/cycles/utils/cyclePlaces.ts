import type { CyclePermissions } from '@/lib/api/endpoints/cycles';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';

// Where a new cycle under Home can go: a team that runs team cycles, or a project that runs
// its own. `ref` names the project to the API, `key` is for the search.
export type CyclePlace =
  | { kind: 'team'; id: number; name: string; ref: string; image: string | null }
  | {
      kind: 'project';
      id: number;
      name: string;
      ref: string;
      key: string;
      teamId: number;
      teamName: string;
      teamImage: string | null;
    };

// The places the person may create a cycle in: the teams first, then the projects by team.
export function cyclePlaces(
  teams: Pick<Team, 'id' | 'name' | 'ref' | 'image'>[],
  projects: Pick<Project, 'id' | 'name' | 'ref' | 'key' | 'teamId' | 'teamName' | 'teamImage'>[],
  rights: Pick<CyclePermissions, 'createTeams' | 'createProjects'>,
): CyclePlace[] {
  return [
    ...teams
      .filter((team) => rights.createTeams.includes(team.id))
      .map((team) => ({
        kind: 'team' as const,
        id: team.id,
        name: team.name,
        ref: team.ref,
        image: team.image,
      })),
    ...projects
      .filter((project) => rights.createProjects.includes(project.id))
      .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.name.localeCompare(b.name))
      .map((project) => ({
        kind: 'project' as const,
        id: project.id,
        name: project.name,
        ref: project.ref,
        key: project.key,
        teamId: project.teamId,
        teamName: project.teamName,
        teamImage: project.teamImage,
      })),
  ];
}
