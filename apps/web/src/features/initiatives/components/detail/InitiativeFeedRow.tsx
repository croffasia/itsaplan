'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  CircleDot,
  CirclePlus,
  Pencil,
  FileText,
  SignalHigh,
  UserRound,
  Users,
  Calendar,
} from 'lucide-react';
import type { InitiativeFeedItem } from '@/lib/api/endpoints/initiatives';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { formatDate } from '@/utils/dates';
import { issuePath } from '@/utils/paths';
import { ACTION_ICON } from '@/utils/activityIcons';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { useActivityText } from '@/hooks/useActivityText';
import { STATUS_META } from '@/utils/initiativeMeta';
import { activityActionIcons } from '@/cloud';

const INITIATIVE_ICON: Record<string, typeof CircleDot> = {
  created: CirclePlus,
  title: Pencil,
  description: FileText,
  status: CircleDot,
  priority: SignalHigh,
  owner: UserRound,
  start_date: Calendar,
  target_date: Calendar,
  team: Users,
};

const fmtDate = (v: string | null) => (v ? formatDate(v) : '');

// A change of the initiative itself is worded here; a change of one of its issues reads as it
// does in that issue's history, followed by the issue's key.
export default function InitiativeFeedRow({ item }: { item: InitiativeFeedItem }) {
  const t = useTranslations('initiatives.feed');
  const tStatus = useTranslations('initiatives.status');
  const ws = useWorkspaceSlug();
  const priorityLabel = usePriorityLabel();
  const relativeTime = useRelativeTime();
  const describeIssueActivity = useActivityText();

  const describeInitiative = (a: InitiativeFeedItem): string => {
    const from = a.payload.from?.value ?? null;
    const to = a.payload.to?.value ?? null;
    switch (a.action) {
      case 'created':
        return t('createdInitiative');
      case 'title':
        return t('renamed', { title: to ?? '' });
      case 'description':
        return to ? t('descriptionUpdated') : t('descriptionCleared');
      case 'status':
        return t('statusSet', {
          status: to && to in STATUS_META ? tStatus(to as keyof typeof STATUS_META) : (to ?? ''),
        });
      case 'priority':
        return to ? t('prioritySet', { priority: priorityLabel(to) }) : t('priorityRemoved');
      case 'owner':
        return to ? t('ownerSet', { name: to }) : t('ownerRemoved', { name: from ?? '' });
      case 'start_date':
        return to ? t('startDateSet', { date: fmtDate(to) }) : t('startDateRemoved');
      case 'target_date':
        return to ? t('targetDateSet', { date: fmtDate(to) }) : t('targetDateRemoved');
      case 'team':
        return to ? t('teamSet', { team: to }) : t('teamRemoved');
      default:
        return a.action ?? '';
    }
  };

  const onIssue = item.source === 'issue';
  const icons: Record<string, typeof CircleDot> = onIssue
    ? { ...activityActionIcons, ...ACTION_ICON }
    : INITIATIVE_ICON;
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
