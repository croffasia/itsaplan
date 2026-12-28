'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  NotificationSettingsPatch,
  WorkspaceNotificationSettings,
} from '@/lib/api/endpoints/notificationSettings';
import { useUpdateWorkspaceNotificationSettings } from '@/services/workspaces.service';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SectionPageView from '@/components/common/page/SectionPageView';
import SettingsSection from '@/components/common/page/SettingsSection';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WorkspaceTeamsWithOwnSettings from './WorkspaceTeamsWithOwnSettings';
import WorkspaceTelegramOwnBot from './WorkspaceTelegramOwnBot';

// The switch and the choice of bot save on change. An own bot is saved by its card's button
// once it has a token.
export default function WorkspaceTelegramForm({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceNotificationSettings;
}) {
  const t = useTranslations('teams.workspace.telegram');
  const update = useUpdateWorkspaceNotificationSettings(workspaceId);
  const { telegram, instanceBotUsername } = settings;
  const [own, setOwn] = useState(telegram.own);

  async function save(patch: NonNullable<NotificationSettingsPatch['telegram']>): Promise<boolean> {
    try {
      await update.mutateAsync({ telegram: patch });
      toast.success(t('saved'));
      return true;
    } catch {
      // The failure already surfaced through the global mutation error toast.
      return false;
    }
  }

  function toggle(enabled: boolean) {
    setOwn(telegram.own);
    void save({ enabled, own: telegram.own });
  }

  async function pickBot(next: boolean) {
    setOwn(next);
    if (next && !telegram.hasBotToken) return;
    if (!(await save({ enabled: true, own: next }))) setOwn(telegram.own);
  }

  return (
    <SectionPageView title={t('title')} description={t('description')}>
      <div className="space-y-8">
        <SettingsSection
          title={t('notifications')}
          description={t('notificationsHint')}
          action={
            <EnabledSwitch
              checked={telegram.enabled}
              disabled={update.isPending}
              onChange={toggle}
            />
          }
        >
          {telegram.enabled && (
            <div className="space-y-6">
              <div className="space-y-1.5 sm:max-w-md">
                <Select
                  value={own ? 'own' : 'instance'}
                  disabled={update.isPending}
                  onValueChange={(v) => void pickBot(v === 'own')}
                >
                  <SelectTrigger aria-label={t('bot')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="instance">{t('instanceBot')}</SelectItem>
                    <SelectItem value="own">{t('ownBot')}</SelectItem>
                  </SelectContent>
                </Select>
                {!own && (
                  <p className="text-xs text-muted-foreground">
                    {instanceBotUsername
                      ? t('instanceBotHint', { bot: `@${instanceBotUsername}` })
                      : t('instanceMissing')}
                  </p>
                )}
              </div>
              {own && (
                <WorkspaceTelegramOwnBot
                  telegram={telegram}
                  saving={update.isPending}
                  onSave={(botToken) => save({ enabled: true, own: true, botToken })}
                />
              )}
            </div>
          )}
        </SettingsSection>
        <WorkspaceTeamsWithOwnSettings workspaceId={workspaceId} settings={settings} />
      </div>
    </SectionPageView>
  );
}
