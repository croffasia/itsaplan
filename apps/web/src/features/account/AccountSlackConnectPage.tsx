'use client';

import { useTranslations } from 'next-intl';
import AccountConnectCallback from './components/shared/AccountConnectCallback';
import { useCompleteSlackLink } from './services/slack.service';

// Where Slack sends a user back after Sign in with Slack (/slack/connect).
export default function AccountSlackConnectPage() {
  const t = useTranslations('account.notifications');
  const complete = useCompleteSlackLink();
  return (
    <AccountConnectCallback
      complete={complete}
      text={{
        title: t('slackAccount'),
        connecting: t('slackConnecting'),
        connected: t('slackConnectedToast'),
        failed: t('slackConnectFailed'),
        cancelled: t('slackConnectCancelled'),
        back: t('slackBack'),
      }}
    />
  );
}
