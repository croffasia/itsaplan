import { Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ApprovalAction } from '@/lib/api/endpoints/agentApprovals';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { approvalActionNote, type ApprovalGroup } from '../../utils/approvalActions';
import { ClampedDescription } from '../ClampedDescription';
import ApprovalActionIcon from './ApprovalActionIcon';

export default function ApprovalActionRow({
  action,
  group,
  canEdit,
  onRemove,
}: {
  action: ApprovalAction;
  group: ApprovalGroup;
  canEdit: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations('approvals.actions');
  const note = approvalActionNote(action);
  return (
    <TableRow>
      <TableCell className="px-3 py-3 align-top whitespace-normal">
        <div className="flex min-w-0 items-start gap-2.5">
          <ApprovalActionIcon group={group} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">{action.title}</span>
            {note && <ClampedDescription text={note} className="pe-10 text-xs" />}
          </div>
        </div>
      </TableCell>
      <TableCell className="truncate px-3 py-3 align-top text-sm text-muted-foreground">
        {group.label}
      </TableCell>
      <TableCell className="px-3 py-2 align-top">
        {canEdit && (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-destructive"
              aria-label={t('remove', { action: action.title })}
              onClick={onRemove}
            >
              <Trash className="size-4" />
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
