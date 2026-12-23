'use client';

import { useState } from 'react';
import { ArrowUpRight, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import RowAction from '@/components/common/RowAction';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import AccessSummary from '@/components/common/permissions/AccessSummary';
import { PermissionGapsMark } from '@/components/common/permissions/PermissionGapsMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useDeleteSystemRole } from '../../services/god.service';

export default function GodRolesTable({
  roles,
  onEdit,
}: {
  roles: Role[];
  onEdit: (role: Role) => void;
}) {
  const t = useTranslations('god.roles');
  const tPermissions = useTranslations('permissions');
  const tCommon = useTranslations('common');
  const deleteRole = useDeleteSystemRole();
  const [deleting, setDeleting] = useState<Role | null>(null);

  return (
    <>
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
            <TableRow key={role.id} className="cursor-pointer" onClick={() => onEdit(role)}>
              <TableCell className="px-3 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">{role.name}</span>
                  <PermissionGapsMark permissions={role.permissions} />
                  {role.isDefault && (
                    <Badge
                      variant="secondary"
                      className="shrink-0 px-1.5 py-0 text-[10px] font-normal"
                    >
                      {t('default')}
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
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          disabled={role.isDefault}
                          aria-label={t('delete')}
                          onClick={() => setDeleting(role)}
                        >
                          <Trash className="size-4" />
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {role.isDefault ? t('defaultUndeletable') : t('delete')}
                    </TooltipContent>
                  </Tooltip>
                  <RowAction
                    icon={ArrowUpRight}
                    label={tCommon('open')}
                    onClick={() => onEdit(role)}
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {deleting && (
        <ConfirmDialog
          title={t('deleteTitle', { name: deleting.name })}
          confirmLabel={t('delete')}
          onConfirm={async () => {
            await deleteRole.mutateAsync(deleting.id);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <p className="text-sm text-muted-foreground">{t('deleteDescription')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
