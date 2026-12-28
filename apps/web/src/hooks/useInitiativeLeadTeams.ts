import { useMemo } from 'react';
import type { InitiativeTeam } from '@/lib/api/endpoints/initiatives';
import { useInitiativePermissionsQuery } from '@/services/initiatives.service';
import { useProjectsQuery } from '@/services/projects.service';

export type LeadTeam = Pick<InitiativeTeam, 'id' | 'name' | 'image'>;

// The lead teams the person may give an initiative of the workspace: the teams they create
// initiatives for, and none (`global`) when they may create global ones. `current` stays
// offered when it is none of them.
export function useInitiativeLeadTeams(workspaceId: number | null, current: LeadTeam | null) {
  const permissions = useInitiativePermissionsQuery(workspaceId).data;
  const projects = useProjectsQuery().data;
  const teams = useMemo(() => {
    const out = new Map<number, LeadTeam>();
    for (const project of projects ?? []) {
      if (permissions?.createTeams.includes(project.teamId) && !out.has(project.teamId)) {
        out.set(project.teamId, {
          id: project.teamId,
          name: project.teamName,
          image: project.teamImage,
        });
      }
    }
    if (current && !out.has(current.id)) out.set(current.id, current);
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [projects, permissions, current]);
  return { teams, global: !!permissions?.create };
}
