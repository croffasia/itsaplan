import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import type { TrashItem, TrashKind } from '@/lib/api/endpoints/trash';
import { usePurgeTrashItem } from '../services/trash.service';

const DELETE_DESCRIPTION = {
  issue: 'deleteForeverIssueDescription',
  comment: 'deleteForeverCommentDescription',
  attachment: 'deleteForeverAttachmentDescription',
} as const satisfies Record<
  TrashKind,
  | 'deleteForeverIssueDescription'
  | 'deleteForeverCommentDescription'
  | 'deleteForeverAttachmentDescription'
>;

export default function TrashDeleteDialog({
  projectKey,
  item,
  onClose,
}: {
  projectKey: string;
  item: TrashItem;
  onClose: () => void;
}) {
  const t = useTranslations('trash');
  const purge = usePurgeTrashItem(projectKey);

  return (
    <ConfirmDialog
      title={t('deleteForeverTitle')}
      confirmLabel={t('deleteForever')}
      onConfirm={async () => {
        await purge.mutateAsync({ kind: item.kind, id: item.id });
        toast.success(t('deletedForever'));
        onClose();
      }}
      onClose={onClose}
    >
      <p className="text-sm">
        <span dir="ltr" className="text-muted-foreground">
          {item.issueIdentifier}
        </span>{' '}
        <bdi className="font-medium">{item.title || t('untitled')}</bdi>
      </p>
      <p className="text-sm text-muted-foreground">{t(DELETE_DESCRIPTION[item.kind])}</p>
    </ConfirmDialog>
  );
}
