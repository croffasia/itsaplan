import {
  CircleDot,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { formatDateTime } from '@/utils/dates';
import { formatSize } from '@/utils/fileSize';
import type { TrashItem, TrashKind } from '@/lib/api/endpoints/trash';
import RowAction from '@/components/common/RowAction';
import { TableCell, TableRow } from '@/components/ui/table';
import { useRestoreTrashItem } from '../services/trash.service';

const KIND = {
  issue: { icon: CircleDot, label: 'kindIssue' },
  comment: { icon: MessageSquare, label: 'kindComment' },
  attachment: { icon: Paperclip, label: 'kindAttachment' },
} as const satisfies Record<
  TrashKind,
  { icon: LucideIcon; label: 'kindIssue' | 'kindComment' | 'kindAttachment' }
>;

export default function TrashRow({
  projectKey,
  item,
  onDelete,
}: {
  projectKey: string;
  item: TrashItem;
  onDelete: (item: TrashItem) => void;
}) {
  const t = useTranslations('trash');
  const tCommon = useTranslations('common');
  const restore = useRestoreTrashItem(projectKey);
  const { icon: KindIcon, label } = KIND[item.kind];

  const details: string[] = [];
  if (item.kind === 'issue') {
    if (item.subtaskCount > 0) details.push(t('subtasksCount', { count: item.subtaskCount }));
    if (item.commentCount > 0) details.push(t('commentsCount', { count: item.commentCount }));
    if (item.attachmentCount > 0)
      details.push(t('attachmentsCount', { count: item.attachmentCount }));
  } else if (item.kind === 'comment') {
    if (item.replyCount > 0) details.push(t('repliesCount', { count: item.replyCount }));
  } else if (item.sizeBytes != null) {
    details.push(formatSize(item.sizeBytes));
  }

  async function handleRestore() {
    if (restore.isPending) return;
    try {
      await restore.mutateAsync({ kind: item.kind, id: item.id, issueId: item.issueId });
      toast.success(t('restored'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon('genericError'));
    }
  }

  return (
    <TableRow className="hover:bg-accent/40">
      <TableCell className="px-3 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-2">
            {item.kind === 'issue' && (
              <span
                dir="ltr"
                className="shrink-0 text-xs font-medium text-subtle-foreground tabular-nums"
              >
                {item.issueIdentifier}
              </span>
            )}
            <span dir="auto" className="min-w-0 truncate text-sm font-medium text-foreground">
              {item.title || t('untitled')}
            </span>
          </div>
          {item.kind !== 'issue' && (
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span dir="ltr" className="shrink-0 text-subtle-foreground tabular-nums">
                {item.issueIdentifier}
              </span>
              {item.issueTitle && (
                <span dir="auto" className="min-w-0 truncate">
                  {item.issueTitle}
                </span>
              )}
            </div>
          )}
          {details.length > 0 && (
            <span className="text-xs text-subtle-foreground">{details.join(' · ')}</span>
          )}
          {item.parentDeleted && (
            <span className="text-xs text-muted-foreground">{t('restoreParentFirst')}</span>
          )}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <KindIcon className="size-3.5 shrink-0 text-subtle-foreground" />
          {t(label)}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground">
        <span dir="auto" className="block truncate">
          {item.deletedBy?.name ?? t('unknownUser')}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground tabular-nums">
        {formatDateTime(item.deletedAt)}
      </TableCell>
      <TableCell className="px-1 py-1.5">
        <div className="flex justify-end gap-0.5">
          {item.canRestore && !item.parentDeleted && (
            <RowAction icon={RotateCcw} label={t('restore')} onClick={() => void handleRestore()} />
          )}
          {item.canDelete && (
            <RowAction
              icon={Trash2}
              label={t('deleteForever')}
              destructive
              onClick={() => onDelete(item)}
            />
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
