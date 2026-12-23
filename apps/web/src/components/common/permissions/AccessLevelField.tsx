'use client';

import type { PermissionCatalog, PermissionResource, Permissions } from '@/lib/api/endpoints/roles';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import {
  accessLevel,
  levelOptions,
  readsWithoutGrant,
  supportedActions,
  withLevel,
  type AccessLevel,
} from '@/utils/permissions';
import { usePermissionLabels } from '@/hooks/usePermissionLabels';
import GhostSelectTrigger from '@/components/common/fields/GhostSelectTrigger';
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';

// Read-only without `onChange`.
export default function AccessLevelField({
  name,
  resources,
  catalog,
  permissions,
  onChange,
}: {
  name: string;
  resources: PermissionResource[];
  catalog: PermissionCatalog;
  permissions: Permissions;
  onChange?: (permissions: Permissions) => void;
}) {
  const t = useTranslations('permissions');
  const { levelLabel, actionsLabel } = usePermissionLabels();
  const level = accessLevel(catalog, permissions, resources);
  const single = resources.length === 1 ? resources[0] : null;
  // A resource alone has no level only when it is out of granting order. It has no name to
  // show then, so it lists the actions it grants.
  const outOfOrder = single !== null && level === null;

  const readable = single !== null && readsWithoutGrant(permissions, single);
  const empty = level === 'none' && !readable;

  const labelOf = (option: AccessLevel) =>
    levelLabel(option === 'none' && readable ? 'read' : option);

  function valueText() {
    if (level !== null) return labelOf(level);
    if (single === null) return t('levels.custom');
    return actionsLabel(
      supportedActions(catalog, single).filter((action) => permissions[single][action]),
    );
  }
  const text = valueText();

  if (!onChange) {
    return (
      <span
        className={cn(
          'shrink-0 text-sm',
          level === null && 'text-muted-foreground',
          empty && 'text-subtle-foreground',
          outOfOrder && 'text-warning',
        )}
      >
        {text}
      </span>
    );
  }

  const options = levelOptions(catalog, resources);
  const actions = options.filter((option) => option !== 'none');

  return (
    <Select
      value={level ?? ''}
      onValueChange={(next) =>
        onChange(withLevel(catalog, permissions, resources, next as AccessLevel))
      }
    >
      <GhostSelectTrigger
        size="sm"
        aria-label={`${name}: ${text}`}
        className={cn(
          'w-44 shrink-0 gap-2 px-2.5',
          empty && 'text-subtle-foreground',
          outOfOrder && 'data-[placeholder]:text-warning',
        )}
      >
        <SelectValue placeholder={text}>{text}</SelectValue>
      </GhostSelectTrigger>
      <SelectContent position="popper" align="end" className="w-60">
        {options.map((option, i) => (
          <SelectItem key={option} value={option}>
            <span className="flex flex-col">
              {labelOf(option)}
              {i > 1 && (
                <span className="text-xs text-muted-foreground">
                  {actionsLabel(actions.slice(0, i))}
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
