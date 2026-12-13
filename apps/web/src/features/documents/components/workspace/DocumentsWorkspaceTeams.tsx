'use client';

import TeamMark from '@/components/common/TeamMark';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeTeamDocumentsPath } from '@/utils/paths';
import type { WorkspaceDocumentsProject } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsRailGroup from '../rail/DocumentsRailGroup';
import DocumentsWorkspaceDnd from './DocumentsWorkspaceDnd';
import DocumentsWorkspaceProject from './DocumentsWorkspaceProject';

// Each project under its team, folded until opened. `locating` is the open page to scroll to.
export default function DocumentsWorkspaceTeams({
  projects,
  activeRef,
  activeTeam,
  activeId,
  expanded,
  locating,
  onToggle,
  onLocated,
}: {
  projects: WorkspaceDocumentsProject[];
  activeRef: string | null;
  activeTeam: string | null;
  activeId: number | null;
  expanded: Set<string>;
  locating: number | null;
  onToggle: (projectRef: string) => void;
  onLocated: () => void;
}) {
  const ws = useWorkspaceSlug();
  const teams = new Map<number, WorkspaceDocumentsProject[]>();
  for (const place of projects) {
    teams.set(place.project.teamId, [...(teams.get(place.project.teamId) ?? []), place]);
  }

  return (
    <DocumentsWorkspaceDnd>
      {[...teams.values()].map((team) => (
        <DocumentsRailGroup
          key={team[0].project.teamId}
          label={team[0].project.teamName}
          icon={<TeamMark name={team[0].project.teamName} small />}
          href={homeTeamDocumentsPath(ws, team[0].project.teamRef)}
          active={activeTeam === team[0].project.teamRef}
        >
          {team.map((place) => (
            <DocumentsWorkspaceProject
              key={place.project.id}
              place={place}
              activeId={activeId}
              expanded={expanded.has(place.project.ref)}
              locate={locating === activeId && place.project.ref === activeRef}
              onToggle={() => onToggle(place.project.ref)}
              onLocated={onLocated}
            />
          ))}
        </DocumentsRailGroup>
      ))}
    </DocumentsWorkspaceDnd>
  );
}
