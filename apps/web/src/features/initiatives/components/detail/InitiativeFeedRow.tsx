'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CircleDot } from 'lucide-react';
import type { InitiativeFeedItem } from '@/lib/api/endpoints/initiatives';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { issuePath } from '@/utils/paths';
import { ACTION_ICON, INITIATIVE_ACTION_ICON } from '@/utils/activityIcons';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useActivityText } from '@/hooks/useActivityText';
import { useInitiativeActivityText } from '@/hooks/useInitiativeActivityText';
import { activityActionIcons } from '@/cloud';

// A change of the initiative itself is worded by useInitiativeActivityText; a change of one of its
// issues reads as it does in that issue's history, followed by the issue's key.
export default function InitiativeFeedRow({ item }: { item: InitiativeFeedItem }) {
  const t = useTranslations('initiatives.feed');
  const ws = useWorkspaceSlug();
  const describeInitiative = useInitiativeActivityText();
  const relativeTime = useRelativeTime();
  const describeIssueActivity = useActivityText();

  const onIssue = item.source === 'issue';
  const icons: Record<string, typeof CircleDot> = onIssue
    ? { ...activityActionIcons, ...ACTION_ICON }
    : INITIATIVE_ACTION_ICON;
  const Icon = (item.action && icons[item.action]) || CircleDot;
  const actor = item.actorName ?? t('system');
  return (
    <li className="flex items-center gap-2.5 text-xs">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-3" />
      </span>
      <span className="min-w-0 text-muted-foreground">
        <span className="font-medium">{actor}</span>{' '}
        {onIssue ? describeIssueActivity(item).line : describeInitiative(item)}
        {onIssue && item.issueIdentifier != null && item.projectRef != null && (
          <>
            {' '}
            <Link
              href={issuePath(ws, item.projectRef, Number(item.issueIdentifier.split('-').pop()))}
              className="text-foreground/70 hover:text-foreground"
            >
              {item.issueIdentifier}
            </Link>
          </>
        )}
        <span className="ms-1.5">· {relativeTime(item.createdAt)}</span>
      </span>
    </li>
  );
}
