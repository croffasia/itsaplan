'use client';

import { useState } from 'react';
import { ArrowUpRight, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import RowAction from '@/components/common/RowAction';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import AccessSummary from '@/components/common/permissions/AccessSummary';
import { PermissionGapsMark } from '@/components/common/permissions/PermissionGapsMark';
import DeleteRoleDialog from './DeleteRoleDialog';

// The roles the team assigns. A system role is god mode's, so it opens to be read and is not
// deleted here. Deleting is the owner's, so a manager gets the row without that action.
// Deleting a role moves what is on it to a role the dialog asks for, which is why it is
// handed every role the team assigns and not only the page on screen.
export default function TeamRolesList({
  teamId,
  roles,
  allRoles,
  pending,
  canOpen,
  canDelete,
  searchTerm,
  onOpen,
}: {
  teamId: number;
  roles: Role[];
  allRoles: Role[];
  pending: boolean;
  canOpen: boolean;
  canDelete: boolean;
  searchTerm: string | undefined;
  onOpen: (role: Role) => void;
}) {
  const t = useTranslations('teams');
  const tPermissions = useTranslations('permissions');
  const tCommon = useTranslations('common');
  const [deleting, setDeleting] = useState<Role | null>(null);

  if (pending) return <ListSkeleton rows={2} rowClassName="h-12" />;
  if (roles.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        {searchTerm === undefined ? t('roles.empty') : t('roles.noMatches', { query: searchTerm })}
      </p>
    );

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[720px] table-fixed">
        <colgroup>
          <col className="w-[26%]" />
          <col className="w-[36%]" />
          <col className="w-[25%]" />
          <col className="w-[13%]" />
        </colgroup>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-3 text-xs font-medium text-muted-foreground">
              {t('columns.role')}
            </TableHead>
            <TableHead className="px-3 text-xs font-medium text-muted-foreground">
              {tPermissions('canChange')}
            </TableHead>
            <TableHead className="px-3 text-xs font-medium text-muted-foreground">
              {tPermissions('canView')}
            </TableHead>
            <TableHead>
              <span className="sr-only">{tCommon('actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {roles.map((role) => (
            <TableRow
              key={role.id}
              className={canOpen ? 'cursor-pointer' : undefined}
              onClick={() => canOpen && onOpen(role)}
            >
              <TableCell className="px-3 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">{role.name}</span>
                  {!role.system && <PermissionGapsMark permissions={role.permissions} />}
                  {role.system && (
                    <Badge
                      variant="outline"
                      className="shrink-0 px-1.5 py-0 text-[10px] font-normal"
                    >
                      {t('roles.system')}
                    </Badge>
                  )}
                  {role.isDefault && (
                    <Badge
                      variant="secondary"
                      className="shrink-0 px-1.5 py-0 text-[10px] font-normal"
                    >
                      {t('roles.default')}
                    </Badge>
                  )}
                </div>
              </TableCell>

              <TableCell className="px-3 py-3 text-sm whitespace-normal">
                <AccessSummary permissions={role.permissions} kind="change" />
              </TableCell>

              <TableCell className="px-3 py-3 text-sm whitespace-normal text-muted-foreground">
                <AccessSummary permissions={role.permissions} kind="view" />
              </TableCell>

              <TableCell className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end">
                  {!role.system && canDelete && (
                    <RowAction
                      icon={Trash}
                      label={t('roles.deleteAction')}
                      destructive
                      onClick={() => setDeleting(role)}
                    />
                  )}
                  {canOpen && (
                    <RowAction
                      icon={ArrowUpRight}
                      label={tCommon('open')}
                      onClick={() => onOpen(role)}
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {deleting && (
        <DeleteRoleDialog
          teamId={teamId}
          role={deleting}
          roles={allRoles}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
