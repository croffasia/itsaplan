'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { PermissionCatalog, Permissions } from '@/lib/api/endpoints/roles';
import { cn } from '@/lib/utils';
import { permissionGaps, type PermissionGroup } from '@/utils/permissions';
import { usePermissionLabels } from '@/hooks/usePermissionLabels';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import AccessLevelField from './AccessLevelField';

export default function AccessLevelGroup({
  group,
  catalog,
  permissions,
  onChange,
}: {
  group: PermissionGroup;
  catalog: PermissionCatalog;
  permissions: Permissions;
  onChange?: (permissions: Permissions) => void;
}) {
  const { groupLabel, resourceLabel } = usePermissionLabels();
  // Starts open on a resource the role is not saved with until it is fixed.
  const [open, setOpen] = useState(() => {
    const gaps = permissionGaps(catalog, permissions);
    return group.resources.length > 1 && group.resources.some((r) => gaps.includes(r));
  });
  const name = groupLabel(group.key);
  const field = { catalog, permissions, onChange };

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-1 text-sm">
      <div className="flex min-h-9 items-center justify-between gap-3">
        {group.resources.length > 1 ? (
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch text-start">
            <ChevronRight
              className={cn(
                'size-4 shrink-0 text-subtle-foreground transition-transform',
                open ? 'rotate-90' : 'rtl:rotate-180',
              )}
            />
            <span className="truncate">{name}</span>
          </CollapsibleTrigger>
        ) : (
          <span className="min-w-0 flex-1 truncate ps-5.5">{name}</span>
        )}
        <AccessLevelField name={name} resources={group.resources} {...field} />
      </div>
      <CollapsibleContent>
        {group.resources.map((resource) => (
          <div key={resource} className="flex min-h-9 items-center justify-between gap-3 ps-5.5">
            <span className="min-w-0 truncate text-muted-foreground">
              {resourceLabel(resource)}
            </span>
            <AccessLevelField name={resourceLabel(resource)} resources={[resource]} {...field} />
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
