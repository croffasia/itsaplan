'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { InstanceDiscordSettings } from '@/lib/api/endpoints/god';
import { useDiscordAppForm } from '@/hooks/useDiscordAppForm';
import DiscordAppFields from '@/components/common/discord/DiscordAppFields';
import SettingsCard from '@/components/common/page/SettingsCard';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import GodSectionPage from '../GodSectionPage';
import { useUpdateInstanceDiscordSettings } from '../../services/god.service';

// The instance application. It can be turned on once both parts are set: without the
// client secret nobody can connect an account, and without the token nothing is sent.
export default function GodDiscordForm({ settings }: { settings: InstanceDiscordSettings }) {
  const t = useTranslations('god.discord');
  const tCommon = useTranslations('common');
  const update = useUpdateInstanceDiscordSettings();
  const form = useDiscordAppForm(settings);
  const [enabled, setEnabled] = useState(settings.enabled);

  const dirty = enabled !== settings.enabled || form.dirty;

  async function save() {
    try {
      await update.mutateAsync({ enabled: enabled && form.complete, ...form.patch });
      form.reset();
      toast.success(t('saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast. A token
      // Discord rejects comes back as a 400 with what it said.
    }
  }

  return (
    <GodSectionPage
      slug="discord"
      actions={
        <Button size="sm" onClick={() => void save()} disabled={!dirty || update.isPending}>
          {update.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
      }
    >
      <SettingsSection
        title={t('app')}
        description={t(form.complete ? 'appConfigured' : 'appMissing')}
        action={
          <EnabledSwitch
            checked={enabled && form.complete}
            onChange={setEnabled}
            disabled={update.isPending || !form.complete}
          />
        }
      >
        <SettingsCard className="p-4">
          <DiscordAppFields app={settings} form={form} />
        </SettingsCard>
      </SettingsSection>
    </GodSectionPage>
  );
}
