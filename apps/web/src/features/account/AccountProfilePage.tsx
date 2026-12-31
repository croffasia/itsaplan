'use client';

import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useAuthConfig } from '@/services/authConfig.service';
import FullPageView from '@/components/common/page/FullPageView';
import AccountProfileAvatar from './components/profile/AccountProfileAvatar';
import AccountProfileDetailsForm from './components/profile/AccountProfileDetailsForm';
import AccountSection from './components/AccountSection';

export default function AccountProfilePage() {
  const t = useTranslations('account.profile');
  const { data: session } = useSession();
  // The username signs in only through the password form.
  const passwordSignIn = useAuthConfig()?.emailPassword !== false;

  return (
    <FullPageView
      label={t('label')}
      title={t('title')}
      description={t('description', { email: session?.user.email ?? '…' })}
    >
      <AccountSection title={t('avatarTitle')} description={t('avatarDescription')}>
        <AccountProfileAvatar />
      </AccountSection>
      <AccountSection
        title={t('detailsTitle')}
        description={passwordSignIn ? t('detailsDescription') : t('detailsDescriptionNoPassword')}
      >
        <AccountProfileDetailsForm />
      </AccountSection>
    </FullPageView>
  );
}
