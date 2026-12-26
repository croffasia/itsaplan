import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { useTranslations } from 'next-intl';
import { emphasis } from '@/utils/emphasis';

export default function DocumentDeleteDialog({
  title,
  onClose,
  onDelete,
}: {
  title: string;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const t = useTranslations('documents');

  return (
    <ConfirmDialog
      title={t('deletePageTitle')}
      confirmLabel={t('deletePermanently')}
      onClose={onClose}
      onConfirm={onDelete}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('deletePageDescription', { title: title.trim() || t('untitled'), ...emphasis })}
      </p>
    </ConfirmDialog>
  );
}
