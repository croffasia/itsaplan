'use client';

import { useTranslations } from 'next-intl';
import type { WorkspaceNotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import { useUpdateWorkspaceNotificationSettings } from '@/services/workspaces.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import { Button } from '@/components/ui/button';
import { useEmailForm } from '../../hooks/useEmailForm';
import EmailSettings from '../EmailSettings';
import WorkspaceTeamsWithOwnSettings from './WorkspaceTeamsWithOwnSettings';

export default function WorkspaceEmailForm({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceNotificationSettings;
}) {
  const t = useTranslations('teams.workspace.email');
  const tCommon = useTranslations('common');
  const form = useEmailForm(settings, useUpdateWorkspaceNotificationSettings(workspaceId));

  return (
    <SectionPageView
      title={t('title')}
      description={t('description')}
      actions={
        <Button size="sm" onClick={() => void form.save()} disabled={!form.dirty || form.saving}>
          {form.saving ? tCommon('saving') : tCommon('save')}
        </Button>
      }
    >
      <div className="space-y-8">
        <EmailSettings form={form} />
        <WorkspaceTeamsWithOwnSettings workspaceId={workspaceId} settings={settings} />
      </div>
    </SectionPageView>
  );
}
