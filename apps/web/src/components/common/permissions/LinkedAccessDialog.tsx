'use client';

import { useTranslations } from 'next-intl';
import type { PermissionResource } from '@/lib/api/endpoints/roles';
import { usePermissionLabels } from '@/hooks/usePermissionLabels';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';

// Asks before a level set on `name` turns on what it needs, or turns off what needs it.
export default function LinkedAccessDialog({
  name,
  opens,
  closes,
  onConfirm,
  onClose,
}: {
  name: string;
  opens: PermissionResource[];
  closes: PermissionResource[];
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('permissions.linked');
  const { resourceLabel, levelLabel } = usePermissionLabels();
  const kind = opens.length > 0 ? 'open' : 'close';

  return (
    <ConfirmDialog
      title={t(`${kind}.title`)}
      confirmLabel={t(`${kind}.confirm`)}
      destructive={false}
      onConfirm={async () => onConfirm()}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">{t(`${kind}.text`, { name })}</p>
      <ul className="list-disc space-y-1 ps-5 text-sm">
        {opens.map((resource) => (
          <li key={resource}>
            {resourceLabel(resource)}{' '}
            <span className="text-muted-foreground">({levelLabel('read')})</span>
          </li>
        ))}
        {closes.map((resource) => (
          <li key={resource}>{resourceLabel(resource)}</li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}
