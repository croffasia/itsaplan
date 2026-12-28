'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CircleDot } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DiscussionKind, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { ACTION_ICON, INITIATIVE_ACTION_ICON, PAGE_ACTION_ICON } from '@/utils/activityIcons';
import { formatDateTime, formatTime } from '@/utils/dates';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { activityActionIcons } from '@/cloud';
import { useDiscussionEventText } from './useDiscussionEventText';

function iconsOf(kind: DiscussionKind, message: DiscussionMessage) {
  if (kind === 'document') return PAGE_ACTION_ICON;
  if (kind === 'initiative' && message.issue == null) return INITIATIVE_ACTION_ICON;
  return { ...activityActionIcons, ...ACTION_ICON };
}

// One event between the messages, drawn like a line of an issue's activity: who changed what,
// and in an initiative's discussion the issue it happened on. A `nested` line is an earlier one
// of a run, opened above its latest line, so it leaves the icon out. A page's edit offers what
// it changed through `onShowChanges`.
export default function DiscussionEvent({
  kind,
  message,
  trailing,
  nested,
  onShowChanges,
}: {
  kind: DiscussionKind;
  message: DiscussionMessage;
  trailing?: ReactNode;
  nested?: boolean;
  onShowChanges?: (message: DiscussionMessage) => void;
}) {
  const t = useTranslations('discussions.events');
  const ws = useWorkspaceSlug();
  const describe = useDiscussionEventText(kind);
  const text = describe(message);
  if (text == null) return null;
  const Icon = (message.action && iconsOf(kind, message)[message.action]) || CircleDot;
  const issue = message.issue;

  return (
    <div className="flex items-start gap-2.5 py-1.5 text-[13px]">
      {nested ? (
        <span className="w-6 shrink-0" />
      ) : (
        <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-3.5" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1 pt-0.5 text-muted-foreground">
        {message.author.name && (
          <span className="font-medium text-foreground/85">{message.author.name} </span>
        )}
        {text}
        {issue && (
          <>
            {' '}
            <Link
              href={issuePath(ws, issue.projectRef, Number(issue.identifier.split('-').pop()))}
              className="font-mono text-xs text-foreground/70 hover:text-foreground"
              dir="ltr"
            >
              {issue.identifier}
            </Link>
          </>
        )}
        {onShowChanges && message.edit && (
          <button
            type="button"
            onClick={() => onShowChanges(message)}
            className="ms-1.5 rounded px-1 text-xs text-foreground/70 hover:bg-accent hover:text-foreground"
          >
            {t('showChanges')}
          </button>
        )}
        {trailing}
      </span>
      <span
        className="shrink-0 pt-0.5 text-xs text-subtle-foreground tabular-nums"
        title={formatDateTime(message.createdAt)}
      >
        {formatTime(message.createdAt)}
      </span>
    </div>
  );
}
