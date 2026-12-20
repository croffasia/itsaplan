import { useCallback } from 'react';
import { usePermissions } from '@/hooks/usePermissions';
import type { PermissionAction, PermissionResource } from '@/lib/api/endpoints/roles';
import { useDocumentSpace } from '../context/documentSpace';

// What the user may do in the Docs of the open space. A team's own Docs and the workspace's have
// no project, so their rights come from the space and cover pages alone; without a space the
// Shell's project decides.
export function useDocumentPermissions() {
  const space = useDocumentSpace();
  const permissions = usePermissions(space?.access);
  const own = space !== null && space.kind !== 'project';
  const projectCan = permissions.can;
  const can = useCallback(
    (resource: PermissionResource, action: PermissionAction) =>
      (!own || resource === 'documents') && projectCan(resource, action),
    [own, projectCan],
  );
  return { ...permissions, can };
}
