'use client';

import type { PermissionResource } from '@/lib/api/endpoints/roles';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import { usePermissions } from '@/hooks/usePermissions';

// A settings page's primary "add" action for the page header, for sections whose
// create form is inline in the list rather than a dialog: the list owns the inline
// form, opened via lifted state. Gated on the section's
// create permission, so it hides for a user who cannot create.
export function SettingsHeaderAddButton({
  resource,
  label,
  onClick,
}: {
  resource: PermissionResource;
  label: string;
  onClick: () => void;
}) {
  const { can } = usePermissions();
  if (!can(resource, 'create')) return null;
  return <PageCreateButton label={label} onClick={onClick} />;
}
