'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  WorkspaceSlackSettings,
  WorkspaceSlackSettingsPatch,
} from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspaceSlackSettings } from '@/services/workspaces.service';
import { useSlackAppForm } from '@/hooks/useSlackAppForm';
import SlackAppFields from '@/components/common/slack/SlackAppFields';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SectionPageView from '@/components/common/page/SectionPageView';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// The switch and the choice of app save on change. An own app is saved by its card's button
// once every part of it is filled in.
export default function WorkspaceSlackForm({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceSlackSettings;
}) {
  const t = useTranslations('teams.workspace.slack');
  const tCommon = useTranslations('common');
  const update = useUpdateWorkspaceSlackSettings(workspaceId);
  const form = useSlackAppForm(settings);
  const [own, setOwn] = useState(settings.own);
  const instance = settings.instanceSlackTeamName;

  async function save(patch: WorkspaceSlackSettingsPatch): Promise<boolean> {
    try {
      await update.mutateAsync(patch);
      form.reset();
      toast.success(t('saved'));
      return true;
    } catch {
      // The failure already surfaced through the global mutation error toast.
      return false;
    }
  }

  function toggle(enabled: boolean) {
    setOwn(settings.own);
    void save({ enabled, own: settings.own });
  }

  async function pickApp(next: boolean) {
    setOwn(next);
    if (next && !form.complete) return;
    if (!(await save({ enabled: true, own: next }))) setOwn(settings.own);
  }

  return (
    <SectionPageView title={t('title')} description={t('description')}>
      <SettingsSection
        title={t('notifications')}
        description={t('notificationsHint')}
        action={
          <EnabledSwitch checked={settings.enabled} disabled={update.isPending} onChange={toggle} />
        }
      >
        {settings.enabled && (
          <div className="space-y-6">
            <div className="space-y-1.5 sm:max-w-md">
              <Select
                value={own ? 'own' : 'instance'}
                disabled={update.isPending}
                onValueChange={(v) => void pickApp(v === 'own')}
              >
                <SelectTrigger aria-label={t('app')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="instance">{t('instanceApp')}</SelectItem>
                  <SelectItem value="own">{t('ownApp')}</SelectItem>
                </SelectContent>
              </Select>
              {!own && (
                <p className="text-xs text-muted-foreground">
                  {instance ? t('instanceAppHint', { workspace: instance }) : t('instanceMissing')}
                </p>
              )}
            </div>
            {own && (
              <SettingsCard className="space-y-4 p-4">
                <SlackAppFields app={settings} form={form} />
                <Button
                  size="sm"
                  disabled={!form.complete || (settings.own && !form.dirty) || update.isPending}
                  onClick={() => void save({ enabled: true, own: true, ...form.patch })}
                >
                  {update.isPending ? tCommon('saving') : tCommon('save')}
                </Button>
              </SettingsCard>
            )}
          </div>
        )}
      </SettingsSection>
    </SectionPageView>
  );
}
