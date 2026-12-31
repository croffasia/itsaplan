import { Hash, Mail, MessagesSquare, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import AccountNotificationDesktop from './AccountNotificationDesktop';
import AccountNotificationPush from './AccountNotificationPush';
import AccountListSection from '../shared/AccountListSection';
import AccountDiscordRow from '../shared/AccountDiscordRow';
import AccountServiceRow from '../shared/AccountServiceRow';
import AccountSlackRows from '../shared/AccountSlackRows';
import AccountTelegramRows from '../shared/AccountTelegramRows';

// A channel the instance does not offer has no row.
export default function AccountNotificationChannels({ email }: { email: boolean }) {
  const t = useTranslations('account.notifications');
  const { data: session } = useSession();
  return (
    <AccountListSection title={t('channels')}>
      {email && <AccountServiceRow icon={<Mail />} name={t('email')} info={session?.user.email} />}
      <AccountTelegramRows icon={<Send />} />
      <AccountSlackRows icon={<Hash />} />
      <AccountDiscordRow icon={<MessagesSquare />} />
      <AccountNotificationPush />
      <AccountNotificationDesktop />
    </AccountListSection>
  );
}
