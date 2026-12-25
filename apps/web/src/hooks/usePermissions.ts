import { useCallback, useContext } from 'react';
import { ProjectAccessCtx } from '@/context/shellContext';
import type { PermissionAction, PermissionResource } from '@/lib/api/endpoints/roles';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';

// The current user's effective access in the active project, read from the payload
// the Shell loads (project.viewer). Owners bypass the matrix (can everything); a
// member is checked against their role's resource x action flags.
//
// These checks gate UI only — hiding a control is convenience, not security. The
// API enforces the same matrix on every request, so a hidden action is also a 403
// if called directly. Mirror the backend one-to-one: can('work_items', 'edit')
// matches the route guard permission: ['work_items', 'edit'].
//
// The project is the Shell's (ProjectAccessCtx). Pass `source` where the context is
// not readable yet (the Shell itself, which renders the provider), or where the
// screen shows another project than the Shell's (the Docs of a workspace's Home).
// Without either one every check is false: no project loaded means no permissions.
export function usePermissions(source?: Pick<ProjectScaffold, 'viewer' | 'permissions'> | null) {
  const access = useContext(ProjectAccessCtx);
  const project = source ?? access;
  const viewer = project?.viewer ?? null;
  const permissions = project?.permissions ?? null;

  const can = useCallback(
    (resource: PermissionResource, action: PermissionAction) =>
      viewer != null && (viewer.role === 'owner' || permissions?.[resource]?.[action] === true),
    [viewer, permissions],
  );

  // Who governs the project's own settings: its owner, or an owner or manager of the
  // team that runs it. Mirrors the projectAdmin guard on the API.
  const isAdmin =
    viewer?.role === 'owner' || viewer?.teamRole === 'owner' || viewer?.teamRole === 'manager';

  // Someone who reaches the project only through their rank in its team or their role in its
  // workspace keeps no preferences in it and gets none of its notifications.
  const isMember = viewer?.via === 'member';

  return { can, role: viewer?.role ?? null, isOwner: viewer?.role === 'owner', isAdmin, isMember };
}
