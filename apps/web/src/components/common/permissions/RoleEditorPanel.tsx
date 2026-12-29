'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PermissionCatalog, Permissions, Role } from '@/lib/api/endpoints/roles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  clientPermissions,
  matrixFromCatalog,
  missingWorkItems,
  outOfOrder,
} from '@/utils/permissions';
import AccessLevelList from './AccessLevelList';
import RolePanel from './RolePanel';
import RoleWarnings from './RoleWarnings';
import RoleStartFrom, { type RoleSource } from './RoleStartFrom';

// Create or edit a role: a team's role or a system role, whichever `onSave` writes. A role
// saved before the granting order, or before some resources needed work items, can break these
// rules: what does is marked, and the role is not saved until it is fixed.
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
  const initial = roles.find((r) => r.isDefault) ?? null;
  const [source, setSource] = useState<RoleSource>(initial);
  const [matrix, setMatrix] = useState<Permissions>(() =>
    matrixFromCatalog(catalog, (role ?? initial)?.permissions),
  );
  const [unordered, missing] = useMemo(
    () => [outOfOrder(catalog, matrix), missingWorkItems(catalog, matrix)],
    [catalog, matrix],
  );
  const broken = unordered.length > 0 || missing.length > 0;

  function startFrom(next: RoleSource) {
    setSource(next);
    setMatrix(
      next === 'client'
        ? clientPermissions(catalog)
        : matrixFromCatalog(catalog, next?.permissions),
    );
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
          <Button onClick={save} disabled={saving || !name.trim() || broken}>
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

      {!role && (
        <RoleStartFrom
          roles={roles}
          client={catalog.resources.some((r) => r.key === 'issue_comments')}
          value={source}
          onChange={startFrom}
        />
      )}

      <RoleWarnings permissions={matrix} unordered={unordered.length > 0} missing={missing} />

      <div className="space-y-1">
        <h3 className="text-sm font-medium">{t('editor.access')}</h3>
        {/* Keyed because a group picks whether it starts open when it mounts. */}
        <AccessLevelList
          key={source === 'client' ? source : source?.id}
          catalog={catalog}
          permissions={matrix}
          onChange={setMatrix}
        />
      </div>
    </RolePanel>
  );
}
