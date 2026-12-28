'use client';

import { Calendar, ChevronDown, ChevronUp, MessageSquare, Pin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Discussion } from '@/lib/api/endpoints/discussions';
import Avatar from '@/components/common/Avatar';
import { PriorityIcon } from '@/components/common/IssueIcons';
import StateIcon from '@/components/common/StateIcon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import IssueQuickPropertiesById from '@/components/common/issue-properties/IssueQuickPropertiesById';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { useAccountPreferences, useUpdateAccountPreferences } from '@/services/preferences.service';
import { formatDate } from '@/utils/dates';
import { STATUS_META } from '@/utils/initiativeMeta';
import DiscussionsInitiativeFields from './DiscussionsInitiativeFields';

const CHIP = 'inline-flex items-center gap-1.5';

// The object pinned above the chat: its state, priority, person and date, and the start of its
// text. An issue's and an initiative's are the controls of their own pages: they change it from
// here for someone who may edit it, and show its values to the rest. It folds to one line, and
// stays folded or open in every discussion of the viewer.
export default function DiscussionsPreview({ discussion }: { discussion: Discussion }) {
  const t = useTranslations('discussions');
  const tStatus = useTranslations('initiatives.status');
  const priorityLabel = usePriorityLabel();
  const relativeTime = useRelativeTime();
  const open = useAccountPreferences().discussionPreviewOpen;
  const save = useUpdateAccountPreferences();
  const { state, status, priority, person, date } = discussion;
  const statusColor = status && status in STATUS_META ? STATUS_META[status as 'active'].color : '';

  const facts = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
      {state && (
        <span className={CHIP}>
          <StateIcon stateType={state.stateType} color={state.color} />
          {state.name}
        </span>
      )}
      {status && (
        <span className={CHIP}>
          <span className="size-2 rounded-full" style={{ backgroundColor: statusColor }} />
          {tStatus(status as 'active')}
        </span>
      )}
      {priority && (
        <span className={CHIP}>
          <PriorityIcon priority={priority} />
          {priorityLabel(priority)}
        </span>
      )}
      {person && (
        <span className={CHIP}>
          <Avatar name={person.name} image={person.image} className="size-4.5 text-[8px]" />
          {person.name}
        </span>
      )}
      {date && (
        <span className={CHIP}>
          <Calendar className="size-3.5" aria-hidden />
          {discussion.kind === 'document'
            ? t('editedAt', { time: relativeTime(date) })
            : formatDate(date)}
        </span>
      )}
      {discussion.openThreads > 0 && (
        <span className={CHIP}>
          <MessageSquare className="size-3.5" aria-hidden />
          {t('openThreads', { count: discussion.openThreads })}
        </span>
      )}
      {discussion.archived && <span>{t('archived')}</span>}
    </div>
  );

  let properties = facts;
  if (discussion.kind === 'issue' && discussion.projectRef) {
    // Editing an issue takes what commenting on it takes: the right to edit work items in a
    // project that is not archived.
    properties = (
      <IssueQuickPropertiesById
        projectRef={discussion.projectRef}
        issueId={discussion.id}
        fallback={facts}
        readOnly={!discussion.canComment || discussion.archived}
        className="mt-0"
      />
    );
  } else if (discussion.kind === 'initiative') {
    properties = <DiscussionsInitiativeFields initiativeId={discussion.id} fallback={facts} />;
  }

  return (
    <section
      aria-label={t('pinned')}
      className={cn(
        'flex shrink-0 flex-col gap-2 border-b px-5 py-2',
        open && discussion.text && 'pb-3.5',
      )}
    >
      <div className="flex items-center gap-3">
        <Pin className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">{properties}</div>
        <Button
          size="icon-sm"
          variant="ghost"
          className="size-7"
          onClick={() => save.mutate({ discussionPreviewOpen: !open })}
          aria-label={open ? t('hidePreview') : t('showPreview')}
          aria-expanded={open}
        >
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </Button>
      </div>
      {open && discussion.text && (
        <p className="line-clamp-2 ps-6.5 pe-10 text-[13px] text-muted-foreground" dir="auto">
          {discussion.text}
        </p>
      )}
    </section>
  );
}
