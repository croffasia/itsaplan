'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  discordOffered,
  useDisconnectDiscord,
  useDiscordAccountQuery,
  useStartDiscordLink,
} from '../../services/discord.service';
import { rememberConnectReturn } from '../../utils/connectReturn';
import AccountConnectButton from './AccountConnectButton';
import AccountServiceRow from './AccountServiceRow';

// The user's Discord account. Connecting leaves for the Discord sign-in.
export default function AccountDiscordRow({ icon }: { icon: ReactNode }) {
  const t = useTranslations('account.notifications');
  const tAccounts = useTranslations('account.accounts');
  const { data } = useDiscordAccountQuery();
  const start = useStartDiscordLink();
  const disconnect = useDisconnectDiscord();

  if (!data || !discordOffered(data)) return null;
  const { link } = data;

  function connect() {
    start.mutate(undefined, {
      onSuccess: ({ url }) => {
        rememberConnectReturn();
        window.location.assign(url);
      },
    });
  }

  return (
    <AccountServiceRow
      icon={icon}
      name={t('discord')}
      info={link ? (link.name ?? link.username) : t('notConnected')}
    >
      <AccountConnectButton
        service={t('discord')}
        connected={link !== null}
        busy={start.isPending || disconnect.isPending}
        disconnectWarning={tAccounts('discordDisconnectWarning')}
        onConnect={connect}
        onDisconnect={async () => {
          await disconnect.mutateAsync();
          toast.success(t('discordDisconnected'));
        }}
      />
    </AccountServiceRow>
  );
}
