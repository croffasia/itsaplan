import { useTranslations } from 'next-intl';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import { emphasis } from '@/utils/emphasis';
import { useIssueTypeIssueCountQuery } from '../../services/settings.service';
import SettingsConfirmDeleteDialog from '../crud/SettingsConfirmDeleteDialog';

// The count comes from the server, so it includes the archived issues the delete also
// leaves without a type.
export default function SettingsIssueTypeDeleteDialog({
  projectKey,
  type,
  onClose,
  onConfirm,
}: {
  projectKey: string;
  type: IssueType;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations('settings.issueTypes');
  const counts = useIssueTypeIssueCountQuery(projectKey, type.id).data;
  return (
    <SettingsConfirmDeleteDialog
      title={t('delete')}
      confirmLabel={t('deleteConfirm')}
      message={
        counts && t.rich('deleteMessage', { name: type.name, count: counts.total, ...emphasis })
      }
      confirmDisabled={!counts}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
