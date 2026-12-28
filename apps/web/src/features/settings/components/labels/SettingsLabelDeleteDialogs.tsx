import { useTranslations } from 'next-intl';
import type { Label as LabelRow, LabelGroup } from '@/lib/api/endpoints/labels';
import { emphasis } from '@/utils/emphasis';
import SettingsConfirmDeleteDialog from '../crud/SettingsConfirmDeleteDialog';

export function SettingsLabelDeleteDialog({
  label,
  issueCount,
  onClose,
  onConfirm,
}: {
  label: LabelRow;
  issueCount: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations('settings.labels');
  return (
    <SettingsConfirmDeleteDialog
      title={t('deleteLabel')}
      confirmLabel={t('deleteLabel')}
      message={t.rich('deleteLabelMessage', { name: label.name, count: issueCount, ...emphasis })}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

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
