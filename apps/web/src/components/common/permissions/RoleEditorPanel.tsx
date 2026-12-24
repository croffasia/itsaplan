'use client';

import { useMemo, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { PermissionCatalog, Permissions, Role } from '@/lib/api/endpoints/roles';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { matrixFromCatalog, permissionGaps } from '@/utils/permissions';
import AccessLevelList from './AccessLevelList';
import RolePanel from './RolePanel';
import RoleStartFrom from './RoleStartFrom';

// Create or edit a role: a team's role or a system role, whichever `onSave` writes. A role
// saved before the granting order can hold resources out of it: they are marked, and the role
// is not saved until they are fixed.
export default function RoleEditorPanel({
  role,
  roles,
  catalog,
  saving,
  onSave,
  onClose,
}: {
  role: Role | null;
  roles: Role[];
  catalog: PermissionCatalog;
  saving: boolean;
  onSave: (input: { name: string; permissions: Permissions }) => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useTranslations('permissions');
  const tCommon = useTranslations('common');
  const [name, setName] = useState(role?.name ?? '');
  const [source, setSource] = useState(() => roles.find((r) => r.isDefault) ?? null);
  const [matrix, setMatrix] = useState<Permissions>(() =>
    matrixFromCatalog(catalog, (role ?? source)?.permissions),
  );
  const gaps = useMemo(() => permissionGaps(catalog, matrix), [catalog, matrix]);

  function startFrom(next: Role | null) {
    setSource(next);
    setMatrix(matrixFromCatalog(catalog, next?.permissions));
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await onSave({ name: trimmed, permissions: matrix });
      onClose();
    } catch {
      // The global handler toasts the reason (e.g. a duplicate name); stay open.
    }
  }

  return (
    <RolePanel
      title={role ? t('editor.titleEdit') : t('editor.titleNew')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={save} disabled={saving || !name.trim() || gaps.length > 0}>
            {role ? t('editor.saveRole') : t('editor.createRole')}
          </Button>
        </>
      }
    >
      <div className="space-y-1.5">
        <Label htmlFor="role-name">{tCommon('name')}</Label>
        <Input
          id="role-name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('editor.namePlaceholder')}
          className="h-9"
        />
      </div>

      {!role && <RoleStartFrom roles={roles} value={source} onChange={startFrom} />}

      {gaps.length > 0 && (
        <Alert className="border-warning/35 bg-warning/10 [&>svg]:text-warning">
          <TriangleAlert />
          <AlertTitle>{t('gaps.title')}</AlertTitle>
          <AlertDescription>{t('gaps.description')}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1">
        <h3 className="text-sm font-medium">{t('editor.access')}</h3>
        {/* Keyed because a group picks whether it starts open when it mounts. */}
        <AccessLevelList
          key={source?.id}
          catalog={catalog}
          permissions={matrix}
          onChange={setMatrix}
        />
      </div>
    </RolePanel>
  );
}
