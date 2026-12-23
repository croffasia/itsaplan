'use client';

import type { PermissionCatalog, Role } from '@/lib/api/endpoints/roles';
import { matrixFromCatalog } from '@/utils/permissions';
import AccessLevelList from './AccessLevelList';
import RolePanel from './RolePanel';

// What a role grants, for whoever assigns it but may not change it.
export default function RoleViewPanel({
  role,
  catalog,
  onClose,
}: {
  role: Role;
  catalog: PermissionCatalog;
  onClose: () => void;
}) {
  return (
    <RolePanel title={role.name} onClose={onClose}>
      <AccessLevelList
        catalog={catalog}
        permissions={matrixFromCatalog(catalog, role.permissions)}
      />
    </RolePanel>
  );
}
