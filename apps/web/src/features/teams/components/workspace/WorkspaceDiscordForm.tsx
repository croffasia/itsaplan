'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { WorkspaceDiscordSettings } from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspaceDiscordSettings } from '@/services/workspaces.service';
import { useDiscordAppForm } from '@/hooks/useDiscordAppForm';
import DiscordAppFields from '@/components/common/discord/DiscordAppFields';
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

export default function WorkspaceDiscordForm({
  workspaceId,
  settings,
}: {
  workspaceId: number;
  settings: WorkspaceDiscordSettings;
}) {
  const t = useTranslations('teams.workspace.discord');
  const tCommon = useTranslations('common');
  const update = useUpdateWorkspaceDiscordSettings(workspaceId);
  const form = useDiscordAppForm(settings);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [own, setOwn] = useState(settings.own);

  // Application fields typed and then hidden again are not sent.
  const ownApp = enabled && own;
  const dirty = enabled !== settings.enabled || own !== settings.own || (ownApp && form.dirty);
  const valid = !ownApp || form.complete;
  const instance = settings.instanceApplicationName;

  async function save() {
    await update.mutateAsync({ enabled, own, ...(ownApp && form.patch) });
    form.reset();
    toast.success(t('saved'));
  }

  return (
    <SectionPageView
      title={t('title')}
      description={t('description')}
      actions={
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!dirty || !valid || update.isPending}
        >
          {update.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
      }
    >
      <SettingsSection
        title={t('notifications')}
        description={t('notificationsHint')}
        action={<EnabledSwitch checked={enabled} onChange={setEnabled} />}
      >
        {enabled && (
          <div className="space-y-6">
            <div className="space-y-1.5 sm:max-w-md">
              <Select value={own ? 'own' : 'instance'} onValueChange={(v) => setOwn(v === 'own')}>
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
                  {instance
                    ? t('instanceAppHint', { application: instance })
                    : t('instanceMissing')}
                </p>
              )}
            </div>
            {own && (
              <SettingsCard className="p-4">
                <DiscordAppFields app={settings} form={form} />
              </SettingsCard>
            )}
          </div>
        )}
      </SettingsSection>
    </SectionPageView>
  );
}
