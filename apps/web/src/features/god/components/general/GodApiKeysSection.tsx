'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ApiKeySettings } from '@/lib/api/endpoints/god';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { useUpdateInstanceApiKeySettings } from '../../services/god.service';
import GodLimitRow from './GodLimitRow';

// The highest limit the api takes.
const MAX_REQUESTS_PER_MINUTE = 100_000;

export default function GodApiKeysSection({ settings }: { settings: ApiKeySettings }) {
  const t = useTranslations('god.general');
  const update = useUpdateInstanceApiKeySettings();
  const cap = settings.requestsPerMinuteCap;
  const max = cap > 0 ? Math.min(cap, MAX_REQUESTS_PER_MINUTE) : MAX_REQUESTS_PER_MINUTE;

  async function save(requestsPerMinute: number) {
    try {
      await update.mutateAsync({ requestsPerMinute });
      toast.success(t('apiKeysSaved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  return (
    <SettingsSection title={t('apiKeys')}>
      <SettingsCard>
        <GodLimitRow
          title={t('keyRequestsPerMinute')}
          description={
            cap > 0
              ? t('keyRequestsPerMinuteHintCapped', { max: cap })
              : t('keyRequestsPerMinuteHint')
          }
          value={settings.requestsPerMinute}
          max={max}
          invalidNote={t('keyRequestsPerMinuteInvalid', { max })}
          disabled={update.isPending}
          inputClassName="w-28"
          onSave={save}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
