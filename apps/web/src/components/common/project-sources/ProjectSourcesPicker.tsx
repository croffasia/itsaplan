import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import type { ProjectSources } from '@/utils/projectSources';
import ProjectSourcesTeam from './ProjectSourcesTeam';

// Picks the teams and projects of one workspace a board or a Home dashboard holds.
export default function ProjectSourcesPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: number;
  value: ProjectSources;
  onChange: (next: ProjectSources) => void;
}) {
  const teams = (useTeamsQuery().data ?? []).filter((team) => team.workspaceId === workspaceId);
  const projects = (useProjectsQuery().data ?? []).filter((p) => !p.archivedAt);

  return (
    <div className="max-h-80 overflow-y-auto">
      {teams.map((team) => (
        <ProjectSourcesTeam
          key={team.id}
          team={team}
          projects={projects.filter((p) => p.teamId === team.id)}
          value={value}
          onChange={onChange}
        />
      ))}
    </div>
  );
}
