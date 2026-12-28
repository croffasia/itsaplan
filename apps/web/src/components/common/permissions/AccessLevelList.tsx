'use client';

import type { PermissionCatalog, Permissions } from '@/lib/api/endpoints/roles';
import { catalogGroups } from '@/utils/permissions';
import AccessLevelGroup from './AccessLevelGroup';

// Read-only without `onChange`.
export default function AccessLevelList({
  catalog,
  permissions,
  onChange,
}: {
  catalog: PermissionCatalog;
  permissions: Permissions;
  onChange?: (permissions: Permissions) => void;
}) {
  return (
    <div className="divide-y divide-divider">
      {catalogGroups(catalog).map((group) => (
        <AccessLevelGroup
          key={group.key}
          group={group}
          catalog={catalog}
          permissions={permissions}
          onChange={onChange}
        />
      ))}
    </div>
  );
}
