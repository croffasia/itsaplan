'use client';

import { useFormatter } from 'next-intl';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { accessSummary } from '@/utils/permissions';
import { usePermissionLabels } from '@/hooks/usePermissionLabels';
import { usePermissionCatalogQuery } from '@/services/roles.service';

export default function AccessSummary({
  permissions,
  kind,
}: {
  permissions: Permissions;
  kind: 'change' | 'view';
}) {
  const format = useFormatter();
  const { groupLabel } = usePermissionLabels();
  const catalog = usePermissionCatalogQuery().data;
  if (!catalog) return null;

  const groups = accessSummary(catalog, permissions)[kind];
  if (groups.length === 0) return <span className="text-faint-foreground">-</span>;
  return format.list(groups.map(groupLabel), { type: 'unit' });
}
