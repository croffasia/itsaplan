'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ApprovalAction } from '@/lib/api/endpoints/agentApprovals';
import { useSetApprovalActions } from '@/services/agentApprovals.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { emphasis } from '@/utils/emphasis';
import { approvalGroupOf, type ApprovalGroup } from '../../utils/approvalActions';
import ApprovalActionRow from './ApprovalActionRow';

const HEAD = 'text-xs font-medium text-muted-foreground';

// Taking an action off the list confirms: the agents then do it without asking.
export default function ApprovalActionsTable({
  teamId,
  actions,
  groups,
  canEdit,
}: {
  teamId: number;
  actions: ApprovalAction[];
  groups: ApprovalGroup[];
  canEdit: boolean;
}) {
  const t = useTranslations('approvals.actions');
  const tCommon = useTranslations('common');
  const save = useSetApprovalActions(teamId);
  const [removing, setRemoving] = useState<ApprovalAction | null>(null);

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[680px] table-fixed">
        <colgroup>
          <col />
          <col className="w-[26%]" />
          <col className="w-24" />
        </colgroup>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD}>{t('action')}</TableHead>
            <TableHead className={HEAD}>{t('tool')}</TableHead>
            <TableHead className={`${HEAD} text-end`}>{tCommon('actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {actions.map((action) => (
            <ApprovalActionRow
              key={action.action}
              action={action}
              group={approvalGroupOf(groups, action)}
              canEdit={canEdit}
              onRemove={() => setRemoving(action)}
            />
          ))}
        </TableBody>
      </Table>
      {removing && (
        <ConfirmDialog
          title={t('removeTitle')}
          confirmLabel={t('removeConfirm')}
          onConfirm={async () => {
            await save.mutateAsync({ actions: [removing.action], ask: false });
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        >
          <p className="text-sm text-muted-foreground">
            {t.rich('removeText', { action: removing.title, ...emphasis })}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
