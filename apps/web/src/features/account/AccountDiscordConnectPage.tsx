'use client';

import { useTranslations } from 'next-intl';
import AccountConnectCallback from './components/shared/AccountConnectCallback';
import { useCompleteDiscordLink } from './services/discord.service';

// Where Discord sends a user back after its sign-in (/discord/connect).
export default function AccountDiscordConnectPage() {
  const t = useTranslations('account.notifications');
  const complete = useCompleteDiscordLink();
  return (
    <AccountConnectCallback
      complete={complete}
      text={{
        title: t('discordAccount'),
        connecting: t('discordConnecting'),
        connected: t('discordConnectedToast'),
        failed: t('discordConnectFailed'),
        cancelled: t('discordConnectCancelled'),
        back: t('discordBack'),
      }}
    />
  );
}
