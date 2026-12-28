'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { NotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import SecretInput from '@/components/common/inputs/SecretInput';
import SettingsCard from '@/components/common/page/SettingsCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

export default function WorkspaceTelegramOwnBot({
  telegram,
  saving,
  onSave,
}: {
  telegram: NotificationSettings['telegram'];
  saving: boolean;
  onSave: (botToken: string) => Promise<boolean>;
}) {
  const t = useTranslations('teams.workspace.telegram');
  const tCommon = useTranslations('common');
  const [botToken, setBotToken] = useState('');

  return (
    <SettingsCard className="space-y-4 p-4">
      <div className="space-y-1.5 sm:max-w-md">
        <Label htmlFor="workspace-telegram-token">{t('botToken')}</Label>
        <SecretInput
          id="workspace-telegram-token"
          value={botToken}
          onChange={setBotToken}
          hasStored={telegram.hasBotToken}
          placeholder="123456789:AA…"
        />
        <p className="text-xs text-muted-foreground">{t('botTokenHint')}</p>
      </div>
      {telegram.botUsername && (
        <p className="text-xs text-muted-foreground">
          {t('ownBotHint', { bot: `@${telegram.botUsername}` })}
        </p>
      )}
      <Button
        size="sm"
        disabled={!botToken || saving}
        onClick={async () => {
          if (await onSave(botToken)) setBotToken('');
        }}
      >
        {saving ? tCommon('saving') : tCommon('save')}
      </Button>
    </SettingsCard>
  );
}
