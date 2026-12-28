'use client';

import { BadgeCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useJoinRequestQuery } from '../services/joinRequests.service';
import { formatDate } from '@/utils/dates';
import Avatar from '@/components/common/Avatar';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import InboxJoinRequestActivity from './InboxJoinRequestActivity';
import InboxJoinRequestAnswer from './InboxJoinRequestAnswer';

// A request to join the workspace, as the person who answers it reads it in the inbox: who asks,
// the answer while it is pending, and what happened to it.
export default function InboxJoinRequest({ id }: { id: number }) {
  const t = useTranslations('inbox.joinRequest');
  const { data: request, isError } = useJoinRequestQuery(id);

  if (isError) return <p className="p-6 text-sm text-muted-foreground">{t('loadFailed')}</p>;
  if (!request) return <PageSkeleton />;
  const { requester } = request;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 xl:px-10">
      <div className="flex max-w-150 flex-col gap-7">
        <div className="flex items-center gap-3.5">
          <Avatar name={requester.name} image={requester.image} className="size-10 text-sm" />
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">
              {t('title', { name: requester.name, workspace: request.workspaceName })}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
              <span dir="ltr">{requester.email}</span>
              {requester.emailVerified && (
                <BadgeCheck
                  role="img"
                  aria-label={t('confirmed')}
                  className="size-3.5 text-primary"
                />
              )}
              <span>· {t('signedUp', { date: formatDate(requester.createdAt) })}</span>
            </p>
          </div>
        </div>
        {request.status === 'pending' && <InboxJoinRequestAnswer request={request} />}
        <InboxJoinRequestActivity request={request} />
      </div>
    </div>
  );
}
