'use client';

import { ListChecks } from 'lucide-react';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { usePermissionCatalogQuery } from '@/services/roles.service';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import AccessLevelList from './AccessLevelList';

export function PermissionsPopover({
  permissions,
  label,
}: {
  permissions: Permissions;
  label: string;
}) {
  const catalog = usePermissionCatalogQuery().data;

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label={label}
              disabled={!catalog}
            >
              <ListChecks className="size-4" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="max-h-96 w-80 overflow-auto px-4 py-2">
        {catalog && <AccessLevelList catalog={catalog} permissions={permissions} />}
      </PopoverContent>
    </Popover>
  );
}
