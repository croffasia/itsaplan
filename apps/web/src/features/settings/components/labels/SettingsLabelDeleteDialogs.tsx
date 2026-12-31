import { useTranslations } from 'next-intl';
import type { Label as LabelRow, LabelGroup } from '@/lib/api/endpoints/labels';
import { emphasis } from '@/utils/emphasis';
import { useLabelIssueCountQuery } from '../../services/settings.service';
import SettingsConfirmDeleteDialog from '../crud/SettingsConfirmDeleteDialog';

// The count comes from the server, so it includes the archived issues the delete also
// takes the label off.
export function SettingsLabelDeleteDialog({
  projectKey,
  label,
  onClose,
  onConfirm,
}: {
  projectKey: string;
  label: LabelRow;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations('settings.labels');
  const counts = useLabelIssueCountQuery(projectKey, label.id).data;
  return (
    <SettingsConfirmDeleteDialog
      title={t('deleteLabel')}
      confirmLabel={t('deleteLabel')}
      message={
        counts &&
        t.rich('deleteLabelMessage', { name: label.name, count: counts.total, ...emphasis })
      }
      confirmDisabled={!counts}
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
