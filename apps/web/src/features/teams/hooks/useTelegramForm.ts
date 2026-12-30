'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { NotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import { useUpdateNotificationSettings } from '@/services/teams.service';

export interface TelegramForm {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  botToken: string;
  setBotToken: (v: string) => void;
  settings: NotificationSettings;
  dirty: boolean;
  saving: boolean;
  save: () => Promise<void>;
}

// The token field is hidden while Telegram is off, so a token typed before turning it off is
// not sent.
export function telegramPatch(enabled: boolean, botToken: string) {
  return { enabled, ...(enabled && botToken.length > 0 ? { botToken } : {}) };
}

// Form state for the Telegram notification provider tab. Shared between the tab's
// Save button and the body fields, so it lives in a hook. The token is sent only when
// changed and Telegram is on.
export function useTelegramForm(teamId: number, settings: NotificationSettings): TelegramForm {
  const t = useTranslations('teams.notifications');
  const update = useUpdateNotificationSettings(teamId);
  const [enabled, setEnabled] = useState(settings.telegram.enabled);
  const [botToken, setBotToken] = useState('');

  const dirty = enabled !== settings.telegram.enabled || (enabled && botToken.length > 0);

  async function save() {
    try {
      await update.mutateAsync({ telegram: telegramPatch(enabled, botToken) });
    } catch {
      // The failure already surfaced through the global mutation error toast.
      return;
    }
    setBotToken('');
    toast.success(t('telegramSaved'));
  }

  return {
    enabled,
    setEnabled,
    botToken,
    setBotToken,
    settings,
    dirty,
    saving: update.isPending,
    save,
  };
}
