'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  useDisconnectTelegram,
  useTelegramAccountLabel,
  useTelegramAccountsQuery,
} from '../../services/telegram.service';
import AccountConnectButton from './AccountConnectButton';
import AccountServiceRow from './AccountServiceRow';
import AccountTelegramConnectDialog from './AccountTelegramConnectDialog';

// The user's Telegram accounts: a row for each bot their projects send through, and for each
// they are still connected to.
export default function AccountTelegramRows({ icon }: { icon: ReactNode }) {
  const t = useTranslations('account.notifications');
  const tAccounts = useTranslations('account.accounts');
  const accountLabel = useTelegramAccountLabel();
  const { data: accounts } = useTelegramAccountsQuery();
  const disconnect = useDisconnectTelegram();
  const [connecting, setConnecting] = useState<string | null>(null);

  return accounts?.map(({ bot, botUsername, link }) => {
    const botName = botUsername ? `@${botUsername}` : t('telegram');
    return (
      <AccountServiceRow
        key={bot}
        icon={icon}
        name={t('telegram')}
        info={
          link
            ? t('telegramLinked', { name: accountLabel(link), bot: botName })
            : t('telegramNotConnected', { bot: botName })
        }
      >
        <AccountConnectButton
          service={t('telegram')}
          connected={link !== null}
          busy={disconnect.isPending}
          disconnectWarning={
            botUsername
              ? tAccounts('telegramBotDisconnectWarning', { bot: botName })
              : tAccounts('telegramDisconnectWarning')
          }
          onConnect={() => setConnecting(bot)}
          onDisconnect={async () => {
            await disconnect.mutateAsync(bot);
            toast.success(t('telegramDisconnected'));
          }}
        />
        <AccountTelegramConnectDialog
          bot={bot}
          open={connecting === bot}
          onOpenChange={(open) => setConnecting(open ? bot : null)}
        />
      </AccountServiceRow>
    );
  });
}
