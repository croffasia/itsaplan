'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { PermissionAction, PermissionResource } from '@/lib/api/endpoints/roles';
import type { AccessLevel } from '@/utils/permissions';

// A key the messages do not carry (a resource added on the API) falls back to its prettified
// slug, so a new permission still reads as words.
export function usePermissionLabels() {
  const t = useTranslations('permissions');
  const format = useFormatter();
  const prettify = (slug: string) => slug.replace(/_/g, ' ');
  // The catalog is served by the API, so a resource or group key can be one the
  // messages do not carry yet; `t.has` decides, and the cast is what lets the key be
  // built at runtime.
  const label = (key: string, fallback: string) => {
    const messageKey = key as Parameters<typeof t.has>[0];
    return t.has(messageKey) ? t(messageKey) : fallback;
  };
  const actionLabel = (action: PermissionAction) => label(`actions.${action}`, prettify(action));

  return {
    resourceLabel: (resource: PermissionResource) =>
      label(`resources.${resource}`, prettify(resource)),
    groupLabel: (key: string) => label(`groups.${key}`, prettify(key)),
    levelLabel: (level: AccessLevel) => {
      if (level === 'none') return t('levels.none');
      return level === 'delete' ? t('levels.full') : actionLabel(level);
    },
    actionsLabel: (actions: PermissionAction[]) =>
      format.list(actions.map(actionLabel), { type: 'unit' }),
  };
}
