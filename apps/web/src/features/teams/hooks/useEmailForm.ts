'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type {
  NotificationEncryption,
  NotificationSettings,
  NotificationSettingsPatch,
} from '@/lib/api/endpoints/notificationSettings';
import type { EmailProvider } from '@/components/common/inputs/ProviderToggle';
import { toPositiveInt } from '@/lib/utils';
import { sameSmtpAccount } from '@/utils/smtpAccount';

export interface EmailForm {
  provider: EmailProvider;
  setProvider: (v: EmailProvider) => void;
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  host: string;
  setHost: (v: string) => void;
  port: string;
  setPort: (v: string) => void;
  encryption: NotificationEncryption;
  setEncryption: (v: NotificationEncryption) => void;
  username: string;
  setUsername: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  // A blank password keeps the stored one.
  passwordStored: boolean;
  timeout: string;
  setTimeout: (v: string) => void;
  apiKey: string;
  setApiKey: (v: string) => void;
  from: string;
  setFrom: (v: string) => void;
  settings: NotificationSettings;
  dirty: boolean;
  saving: boolean;
  save: () => Promise<void>;
}

// An own provider wins when it is on. While email is off, the one that was set up is shown, so
// turning email on again does not move it to the instance provider.
export function providerOf({ system, smtp, resend }: NotificationSettings): EmailProvider {
  if (smtp.enabled) return 'smtp';
  if (resend.enabled) return 'resend';
  if (system.enabled) return 'system';
  if (smtp.host) return 'smtp';
  return resend.hasApiKey ? 'resend' : 'system';
}

// Form state for the email provider of a workspace or a team, written with `update`. Shared
// between the Save button and the body fields, so it lives in a hook. Secrets start blank and
// are sent only when changed. The whole form saves at once.
export function useEmailForm(
  settings: NotificationSettings,
  update: {
    mutateAsync: (input: NotificationSettingsPatch) => Promise<unknown>;
    isPending: boolean;
  },
): EmailForm {
  const t = useTranslations('teams.notifications');

  const initialProvider = providerOf(settings);
  const initialEnabled =
    settings.smtp.enabled || settings.resend.enabled || settings.system.enabled;
  const initialPort = settings.smtp.port == null ? '' : String(settings.smtp.port);
  const initialTimeout = settings.smtp.timeout == null ? '' : String(settings.smtp.timeout);

  const [provider, setProvider] = useState<EmailProvider>(initialProvider);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [host, setHost] = useState(settings.smtp.host);
  const [port, setPort] = useState(initialPort);
  const [encryption, setEncryption] = useState<NotificationEncryption>(settings.smtp.encryption);
  const [username, setUsername] = useState(settings.smtp.username);
  const [password, setPassword] = useState('');
  const [timeout, setTimeout] = useState(initialTimeout);
  const [apiKey, setApiKey] = useState('');
  const [from, setFrom] = useState(settings.from);

  const passwordStored =
    settings.smtp.hasPassword &&
    sameSmtpAccount(settings.smtp, { host, port, encryption, username });
  const smtpDirty =
    host !== settings.smtp.host ||
    port !== initialPort ||
    encryption !== settings.smtp.encryption ||
    username !== settings.smtp.username ||
    timeout !== initialTimeout ||
    password.length > 0;
  const dirty =
    provider !== initialProvider ||
    enabled !== initialEnabled ||
    (provider !== 'system' && from !== settings.from) ||
    (provider === 'smtp' ? smtpDirty : provider === 'resend' ? apiKey.length > 0 : false);

  async function save() {
    try {
      await update.mutateAsync({
        system: { enabled: provider === 'system' && enabled },
        smtp: {
          enabled: provider === 'smtp' && enabled,
          host: host.trim(),
          port: toPositiveInt(port),
          encryption,
          username: username.trim(),
          ...(password.length > 0 ? { password } : {}),
          timeout: toPositiveInt(timeout),
        },
        resend: {
          enabled: provider === 'resend' && enabled,
          ...(apiKey.length > 0 ? { apiKey } : {}),
        },
        from: from.trim(),
      });
    } catch {
      // The failure already surfaced through the global mutation error toast.
      return;
    }
    setPassword('');
    setApiKey('');
    toast.success(t('emailSaved'));
  }

  return {
    provider,
    setProvider,
    enabled,
    setEnabled,
    host,
    setHost,
    port,
    setPort,
    encryption,
    setEncryption,
    username,
    setUsername,
    password,
    setPassword,
    passwordStored,
    timeout,
    setTimeout,
    apiKey,
    setApiKey,
    from,
    setFrom,
    settings,
    dirty,
    saving: update.isPending,
    save,
  };
}
