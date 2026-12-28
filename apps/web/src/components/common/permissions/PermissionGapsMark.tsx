'use client';

import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { missingWorkItems, outOfOrder } from '@/utils/permissions';
import { usePermissionCatalogQuery } from '@/services/roles.service';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Marks a role that is not saved as it stands, for whoever can edit the role.
export function PermissionGapsMark({ permissions }: { permissions: Permissions }) {
  const t = useTranslations('permissions');
  const catalog = usePermissionCatalogQuery().data;
  if (!catalog) return null;
  const unordered = outOfOrder(catalog, permissions).length > 0;
  if (!unordered && missingWorkItems(catalog, permissions).length === 0) return null;
  const hint = unordered ? t('gaps.hint') : t('missing.hint');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={hint}
          tabIndex={0}
          className="shrink-0 rounded-sm text-warning"
        >
          <CircleAlert className="size-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
