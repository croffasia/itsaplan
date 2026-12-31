import { useTranslations } from 'next-intl';
import type { LabelGroup } from '@/lib/api/endpoints/labels';
import { emphasis } from '@/utils/emphasis';
import SettingsConfirmDeleteDialog from '../crud/SettingsConfirmDeleteDialog';

export function SettingsLabelGroupDeleteDialog({
  group,
  labelCount,
  onClose,
  onConfirm,
}: {
  group: LabelGroup;
  labelCount: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations('settings.labels');
  return (
    <SettingsConfirmDeleteDialog
      title={t('deleteGroup')}
      confirmLabel={t('deleteGroup')}
      message={t.rich('deleteGroupMessage', { name: group.name, count: labelCount, ...emphasis })}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
