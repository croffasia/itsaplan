'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import { usePermissionCatalogQuery } from '@/services/roles.service';
import RoleEditorPanel from '@/components/common/permissions/RoleEditorPanel';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import GodSectionPage from './components/GodSectionPage';
import GodRolesTable from './components/roles/GodRolesTable';
import {
  useCreateSystemRole,
  useSystemRolesQuery,
  useUpdateSystemRole,
} from './services/god.service';

// The system roles: permission matrices that belong to no team, which only the
// instance owner creates and edits.
export default function GodRolesPage() {
  const t = useTranslations('god.roles');
  const rolesQuery = useSystemRolesQuery();
  const catalog = usePermissionCatalogQuery().data ?? null;
  const createRole = useCreateSystemRole();
  const updateRole = useUpdateSystemRole();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const roles = rolesQuery.data ?? [];

  return (
    <GodSectionPage
      slug="roles"
      widthClassName="max-w-none"
      toolbar={
        <PageToolbar
          create={
            <PageCreateButton
              label={t('newRole')}
              disabled={!catalog || !rolesQuery.isSuccess}
              onClick={() => setCreating(true)}
            />
          }
        />
      }
    >
      {rolesQuery.isPending ? (
        <ListSkeleton rows={3} rowClassName="h-12" />
      ) : roles.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <GodRolesTable roles={roles} onEdit={setEditing} />
      )}

      {(creating || editing) && catalog && (
        <RoleEditorPanel
          role={editing}
          roles={roles}
          catalog={catalog}
          saving={createRole.isPending || updateRole.isPending}
          onSave={(input) =>
            editing
              ? updateRole.mutateAsync({ roleId: editing.id, patch: input })
              : createRole.mutateAsync(input)
          }
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
    </GodSectionPage>
  );
}
