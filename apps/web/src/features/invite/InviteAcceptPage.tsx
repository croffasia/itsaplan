'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import BrandCardPage from '@/components/common/page/BrandCardPage';
import LanguageSelect from '@/components/common/LanguageSelect';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { useInviteQuery } from './services/invite.service';
import InviteInfo from './components/InviteInfo';
import InviteNotice from './components/InviteNotice';
import InviteStep from './components/InviteStep';

// The public invite accept screen (/invite/:token). Reachable without a session:
// a logged-out invitee registers or signs in here and joins in one step; a
// logged-in one accepts or rejects directly. Styled like the auth screens.
export default function InviteAcceptPage({ token }: { token: string }) {
  const t = useTranslations('invite');
  const inviteQuery = useInviteQuery(token);
  const tScreens = useTranslations('meta.screens');
  useDocumentTitle(tScreens('invitation'));
  const invite = inviteQuery.data;

  // The heading reflects the invite state so the copy never contradicts the body
  // (e.g. an invalid link must not read "Accept your invitation").
  let title = t('title');
  let subtitle = t('subtitle');
  let body = <ListSkeleton rows={3} rowClassName="h-12" />;

  if (!inviteQuery.isPending && !invite) {
    title = t('notFoundTitle');
    subtitle = t('notFoundSubtitle');
    body = (
      <InviteNotice>
        <Button asChild variant="outline">
          <Link href="/login">{t('goToSignIn')}</Link>
        </Button>
      </InviteNotice>
    );
  } else if (invite) {
    if (invite.status !== 'pending') {
      title = t('closedTitle');
      subtitle = t('closedSubtitle', { status: invite.status });
    } else if (invite.expired) {
      title = t('expiredTitle');
      subtitle = t('expiredSubtitle');
    } else if (invite.locked) {
      title = t('lockedTitle');
      subtitle = t('lockedSubtitle');
    }
    body = (
      <div className="flex flex-col gap-6">
        <InviteInfo invite={invite} />
        <InviteStep token={token} invite={invite} />
      </div>
    );
  }

  return (
    <BrandCardPage subtitle={t('brandSubtitle')} footer={<LanguageSelect />}>
      <div className="p-6 md:p-8">
        <div className="mb-6 flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-balance text-muted-foreground">{subtitle}</p>
        </div>
        {body}
      </div>
    </BrandCardPage>
  );
}
