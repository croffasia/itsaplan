import { TriangleAlert } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { PermissionResource, Permissions } from '@/lib/api/endpoints/roles';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { usePermissionLabels } from '@/hooks/usePermissionLabels';

export default function RoleWarnings({
  permissions,
  unordered,
  missing,
}: {
  permissions: Permissions;
  unordered: boolean;
  missing: PermissionResource[];
}) {
  const t = useTranslations('permissions');
  const format = useFormatter();
  const { resourceLabel } = usePermissionLabels();
  return (
    <>
      {permissions.issue_comments?.create &&
        permissions.work_items.read &&
        !permissions.work_items.edit &&
        !permissions.internal_comments?.read && (
          <p className="text-sm text-muted-foreground">{t('editor.clientHint')}</p>
        )}

      {unordered && (
        <Alert className="border-warning/35 bg-warning/10 [&>svg]:text-warning">
          <TriangleAlert />
          <AlertTitle>{t('gaps.title')}</AlertTitle>
          <AlertDescription>{t('gaps.description')}</AlertDescription>
        </Alert>
      )}
      {missing.length > 0 && (
        <Alert className="border-warning/35 bg-warning/10 [&>svg]:text-warning">
          <TriangleAlert />
          <AlertTitle>{t('missing.title')}</AlertTitle>
          <AlertDescription>
            {t('missing.description', { list: format.list(missing.map(resourceLabel)) })}
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}
