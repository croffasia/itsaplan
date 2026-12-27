import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { GitManagedRepository, GitProviderConnection } from '@/lib/api/endpoints/git';
import { usePermissions } from '@/hooks/usePermissions';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsRow from '@/components/common/page/SettingsRow';
import Modal from '@/components/common/overlay/Modal';
import { Switch } from '@/components/ui/switch';
import { useUpdateGitRepository } from '../../services/settings.service';
import GitColumnSelect from './GitColumnSelect';
import GitCommentPushRow from './GitCommentPushRow';
import GitIssueImport from './GitIssueImport';
import GitIssueSyncModeSelect from './GitIssueSyncModeSelect';
import GitLabelMappingList from './GitLabelMappingList';

// The issue sync of one connected repository. Every control writes immediately.
export default function GitRepositorySettingsDialog({
  project,
  connection,
  repository,
  onClose,
}: {
  project: ProjectDetail;
  connection: GitProviderConnection;
  repository: GitManagedRepository;
  onClose: () => void;
}) {
  const t = useTranslations('settings.git');
  const { can } = usePermissions();
  const projectKey = project.project.ref;
  const update = useUpdateGitRepository(projectKey);
  const change = (patch: Parameters<typeof update.mutate>[0]['patch']) =>
    update.mutate({ repositoryId: repository.id, patch });
  const syncing = repository.issueSync !== 'off';
  // The import runs page by page from this dialog, so it stays open until the import ends.
  const [importing, setImporting] = useState(false);

  return (
    <Modal
      title={t('repositorySettings')}
      description={
        <>
          <bdi className="block truncate font-medium text-foreground">{repository.fullName}</bdi>
          {t('issueSyncHint')}
        </>
      }
      onClose={() => !importing && onClose()}
      hideClose={importing}
      wide
    >
      <div className="space-y-4">
        <SettingsCard className="divide-y divide-border/60">
          <SettingsRow
            title={t('issueSync')}
            description={t(`issueSyncModeHints.${repository.issueSync}`)}
            control={
              <GitIssueSyncModeSelect
                value={repository.issueSync}
                onChange={(issueSync) => change({ issueSync })}
              />
            }
          />
          {syncing && (
            <>
              <SettingsRow
                title={t('issueColumn')}
                description={t('issueColumnHint')}
                control={
                  <GitColumnSelect
                    columns={project.columns}
                    value={repository.issueColumnId}
                    noneLabel={t('issueColumnNone')}
                    onChange={(issueColumnId) => change({ issueColumnId })}
                  />
                }
              />
              <SettingsRow
                title={t('issueComments')}
                description={t('issueCommentsHint')}
                control={
                  <Switch
                    checked={repository.issueComments}
                    onCheckedChange={(issueComments) => change({ issueComments })}
                  />
                }
              />
              {repository.issueSync === 'two_way' && repository.issueComments && (
                <GitCommentPushRow
                  connection={connection}
                  checked={repository.issueCommentsPush}
                  onChange={(issueCommentsPush) => change({ issueCommentsPush })}
                />
              )}
              {can('work_items', 'create') && (
                <GitIssueImport
                  projectKey={projectKey}
                  repositoryId={repository.id}
                  onRunningChange={setImporting}
                />
              )}
            </>
          )}
        </SettingsCard>
        {syncing && (
          <GitLabelMappingList
            projectKey={projectKey}
            repositoryId={repository.id}
            labels={project.labels}
            issueTypes={project.issueTypes}
            onChange={(labelMappings) => change({ labelMappings })}
          />
        )}
      </div>
    </Modal>
  );
}
