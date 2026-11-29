'use client';

import { useTranslations } from 'next-intl';
import AccountListSection from '../shared/AccountListSection';
import AccountDiscordRow from '../shared/AccountDiscordRow';
import AccountSlackRows from '../shared/AccountSlackRows';
import AccountTelegramRow from '../shared/AccountTelegramRow';
import AccountServiceMark from './AccountServiceMark';
import { discordOffered, useDiscordAccountQuery } from '../../services/discord.service';
import { useSlackAccountsQuery } from '../../services/slack.service';
import { telegramOffered, useTelegramAccountQuery } from '../../services/telegram.service';

// The user's Telegram, Slack and Discord accounts. The section is left out while the
// instance offers none of them.
export default function AccountMessengers() {
  const t = useTranslations('account.accounts');
  const { data: telegram } = useTelegramAccountQuery();
  const { data: slack } = useSlackAccountsQuery();
  const { data: discord } = useDiscordAccountQuery();

  if (
    !(telegram && telegramOffered(telegram)) &&
    !slack?.length &&
    !(discord && discordOffered(discord))
  )
    return null;

  return (
    <AccountListSection
      title={t('messengers')}
      description={t('messengersDescription')}
      help={t('messengersHelp')}
    >
      <AccountTelegramRow icon={<AccountServiceMark service="telegram" />} />
      <AccountSlackRows icon={<AccountServiceMark service="slack" />} />
      <AccountDiscordRow icon={<AccountServiceMark service="discord" />} />
    </AccountListSection>
  );
}
