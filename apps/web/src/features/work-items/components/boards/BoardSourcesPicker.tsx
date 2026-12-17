import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import BoardSourcesTeam from './BoardSourcesTeam';

export interface BoardSources {
  teamIds: number[];
  projectIds: number[];
}

// The teams and projects of one workspace a board holds.
export default function BoardSourcesPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: number;
  value: BoardSources;
  onChange: (next: BoardSources) => void;
}) {
  const teams = (useTeamsQuery().data ?? []).filter((team) => team.workspaceId === workspaceId);
  const projects = (useProjectsQuery().data ?? []).filter((p) => !p.archivedAt);

  return (
    <div className="max-h-80 overflow-y-auto">
      {teams.map((team) => (
        <BoardSourcesTeam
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
