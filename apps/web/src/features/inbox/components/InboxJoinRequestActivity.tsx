'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { JoinRequest } from '@/lib/api/endpoints/joinRequests';
import { useAnswerJoinRequest } from '../services/joinRequests.service';
import { useRelativeTime } from '@/context/relativeTimeContext';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';

const b = (chunks: ReactNode) => <span className="font-medium text-foreground">{chunks}</span>;

// What happened to a request: when it was asked, and how it was answered. A decline can be taken
// back, which opens the request again.
export default function InboxJoinRequestActivity({ request }: { request: JoinRequest }) {
  const t = useTranslations('inbox.joinRequest');
  const relativeTime = useRelativeTime();
  const answer = useAnswerJoinRequest(request.id);
  const { requester } = request;
  const responder = request.respondedByName ?? t('someone');
  const answeredAt = request.respondedAt && (
    <span className="shrink-0">{relativeTime(request.respondedAt)}</span>
  );

  return (
    <section className="border-t pt-5">
      <h2 className="text-[13px] font-medium text-muted-foreground">{t('activity')}</h2>
      <ul className="mt-3 space-y-3 text-[13px] text-muted-foreground">
        <li className="flex items-center gap-2.5">
          <Avatar name={requester.name} image={requester.image} />
          <span className="min-w-0 flex-1">
            {t.rich('asked', { name: requester.name, workspace: request.workspaceName, b })}
          </span>
          <span className="shrink-0">{relativeTime(request.createdAt)}</span>
        </li>
        {request.status === 'accepted' && request.project && (
          <li className="flex items-center gap-2.5">
            <Avatar name={responder} image={request.respondedByImage} />
            <span className="min-w-0 flex-1">
              {t.rich('added', {
                who: responder,
                name: requester.name,
                project: request.project.name,
                role: request.roleName ?? '',
                b,
              })}
            </span>
            {answeredAt}
          </li>
        )}
        {request.status === 'declined' && (
          <li className="flex items-center gap-2.5">
            <Avatar name={responder} image={request.respondedByImage} />
            <span className="min-w-0 flex-1">{t.rich('declined', { who: responder, b })}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              disabled={answer.reopen.isPending}
              onClick={() => answer.reopen.mutate()}
            >
              {t('undo')}
            </Button>
            {answeredAt}
          </li>
        )}
      </ul>
    </section>
  );
}
