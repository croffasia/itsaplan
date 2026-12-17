import {
  parseSpaceKey,
  type DocumentRights,
  type DocumentSpaceKey,
} from '@/lib/api/endpoints/documents';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { revScope } from '@/utils/revScopes';
import type { DocumentsSpace } from '../context/documentSpace';

// The rights on a team's own Docs or the workspace's, in the shape a project's access has, so
// the Docs screens check every space the same way. Whoever runs the space acts as a project
// owner does on its pages; the matrix holds Docs alone.
export function spaceAccessOf(
  rights: DocumentRights,
  manage: boolean,
): Pick<ProjectScaffold, 'viewer' | 'permissions'> {
  return {
    viewer: { role: manage ? 'owner' : 'member', teamRole: null, via: 'member' },
    permissions: { documents: rights } as Partial<Permissions> as Permissions,
  };
}

export function projectSpaceOf(scaffold: ProjectScaffold, workspaceId: number): DocumentsSpace {
  const { project } = scaffold;
  return {
    key: project.ref,
    kind: 'project',
    name: project.name,
    workspaceId,
    teamId: project.teamId,
    projectId: project.id,
    access: scaffold,
    people: scaffold.assignees,
    sharingEnabled: scaffold.sharingEnabled,
  };
}

// The change marker that moves when a page of the space changes. A project's is read by its id.
export function spaceRevScope(key: DocumentSpaceKey, projectId: number | null): string | null {
  const space = parseSpaceKey(key);
  if (space.kind === 'team') return revScope.teamDocuments(space.teamId);
  if (space.kind === 'workspace') return revScope.workspaceDocuments(space.workspaceId);
  return projectId !== null ? revScope.documents(projectId) : null;
}
