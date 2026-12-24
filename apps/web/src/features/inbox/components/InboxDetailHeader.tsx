'use client';

import Link from 'next/link';
import { ChevronLeft, Maximize2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useNotificationKinds } from '@/cloud';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { Button } from '@/components/ui/button';
import { notificationPath, type NotificationRefs } from '@/utils/inboxNotification';
import { splitProjectRef } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

export default function InboxDetailHeader({
  refs,
  notification: n,
  isMobile,
  onBack,
}: {
  refs: NotificationRefs;
  notification: Pick<
    Notification,
    | 'type'
    | 'projectId'
    | 'documentTeamId'
    | 'issueSeq'
    | 'issueCommentId'
    | 'documentId'
    | 'documentTitle'
    | 'joinRequestId'
    | 'initiativeId'
    | 'initiativeTitle'
    | 'extensionId'
    | 'extensionTitle'
  >;
  isMobile: boolean;
  onBack: () => void;
}) {
  const t = useTranslations('inbox');
  const ws = useWorkspaceSlug();
  const tIssue = useTranslations('issue');
  const tDocuments = useTranslations('documents');
  const openLabel = tIssue('openAsPage');
  const href = notificationPath(n, ws, refs, useNotificationKinds());
  let label = `${splitProjectRef(refs.project ?? '').key}-${n.issueSeq}`;
  if (n.joinRequestId != null) label = t('joinRequest.label');
  else if (n.initiativeId != null) label = n.initiativeTitle ?? '';
  else if (n.extensionId != null) label = n.extensionTitle ?? '';
  else if (n.documentId != null) label = n.documentTitle?.trim() || tDocuments('untitled');

  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 sm:px-6 xl:px-10">
      {isMobile && (
        <Button variant="ghost" size="sm" className="-ms-2 gap-1.5" onClick={onBack}>
          <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          {t('backToList')}
        </Button>
      )}
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{label}</span>
      {href && (
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-9 text-muted-foreground hover:text-foreground sm:size-7"
        >
          <Link href={href} title={openLabel} aria-label={openLabel}>
            <Maximize2 aria-hidden="true" />
          </Link>
        </Button>
      )}
    </div>
  );
}
