'use client';

import TeamMark from '@/components/common/TeamMark';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeTeamDocumentsPath, homeWorkspaceDocumentsPath } from '@/utils/paths';
import { viewerCan } from '@/utils/permissions';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsRailGroup from '../rail/DocumentsRailGroup';
import DocumentsWorkspaceDnd from './DocumentsWorkspaceDnd';
import DocumentsWorkspaceSpace from './DocumentsWorkspaceSpace';

interface Team {
  id: number;
  name: string;
  image: string | null;
  ref: string;
  own: WorkspaceDocumentsSpace | null;
  projects: WorkspaceDocumentsSpace[];
}

// The workspace with its own pages, then each team with its own pages and its projects that hold
// pages, each project folded until opened. A space with no pages shows only where the user may add
// one. `filled` are the spaces with pages, `folded` the workspace and teams folded by their space
// keys, `locating` the open page to scroll to.
export default function DocumentsWorkspaceSpaces({
  spaces,
  filled,
  folded,
  activeKey,
  activeTeam,
  ownActive,
  activeId,
  expanded,
  locating,
  onToggle,
  onFold,
  onLocated,
}: {
  spaces: WorkspaceDocumentsSpace[];
  filled: Set<string>;
  folded: Set<string>;
  activeKey: string | null;
  activeTeam: string | null;
  ownActive: boolean;
  activeId: number | null;
  expanded: Set<string>;
  locating: number | null;
  onToggle: (spaceKey: string) => void;
  onFold: (spaceKey: string) => void;
  onLocated: () => void;
}) {
  const ws = useWorkspaceSlug();
  const shown = (space: WorkspaceDocumentsSpace) =>
    filled.has(space.key) || space.key === activeKey;
  const creatable = (space: WorkspaceDocumentsSpace) =>
    viewerCan(space.access, 'documents', 'create');
  const locate = (space: WorkspaceDocumentsSpace) =>
    locating === activeId && space.key === activeKey;

  const own = spaces.find((space) => space.kind === 'workspace');
  const teams = new Map<number, Team>();
  for (const space of spaces) {
    if (space.teamId === null) continue;
    const team = teams.get(space.teamId) ?? {
      id: space.teamId,
      name: space.teamName ?? '',
      image: space.teamImage,
      ref: space.teamRef ?? '',
      own: null,
      projects: [],
    };
    if (space.kind === 'team') team.own = space;
    else if (shown(space)) team.projects.push(space);
    teams.set(space.teamId, team);
  }

  const project = (space: WorkspaceDocumentsSpace) => (
    <DocumentsWorkspaceSpace
      key={space.key}
      space={space}
      activeId={activeId}
      expanded={expanded.has(space.key)}
      locate={locate(space)}
      onToggle={() => onToggle(space.key)}
      onLocated={onLocated}
    />
  );
  const group = (space: WorkspaceDocumentsSpace) => ({
    space,
    filled: shown(space),
    activeId,
    expanded: !folded.has(space.key),
    locate: locate(space),
    onToggle: () => onFold(space.key),
    onLocated,
  });
  const team = ({ id, name, image, ref, own: teamOwn, projects }: Team) => {
    const href = homeTeamDocumentsPath(ws, ref);
    const active = activeTeam === ref || activeTeam === String(id);
    if (teamOwn && (projects.length > 0 || shown(teamOwn) || creatable(teamOwn))) {
      return (
        <DocumentsWorkspaceSpace key={id} {...group(teamOwn)} href={href} active={active}>
          {projects.map(project)}
        </DocumentsWorkspaceSpace>
      );
    }
    // Without its own Docs a team only names the projects under it.
    if (projects.length === 0) return null;
    return (
      <DocumentsRailGroup
        key={id}
        label={name}
        icon={<TeamMark name={name} image={image} small />}
        href={href}
        active={active}
      >
        {projects.map(project)}
      </DocumentsRailGroup>
    );
  };

  return (
    <DocumentsWorkspaceDnd>
      {own && (shown(own) || creatable(own)) && (
        <DocumentsWorkspaceSpace
          {...group(own)}
          href={homeWorkspaceDocumentsPath(ws)}
          active={ownActive}
        />
      )}
      {[...teams.values()].map(team)}
    </DocumentsWorkspaceDnd>
  );
}
