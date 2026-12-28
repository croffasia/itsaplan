'use client';

import type { ReactNode } from 'react';
import { CalendarClock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ApprovalSubject, ApprovalSubjectCard } from '@/lib/api/endpoints/agentApprovals';
import ProgressBar from '@/components/common/ProgressBar';
import { useSubjectCounts } from '@/hooks/useSubjectCounts';
import { formatShortDate } from '@/utils/dates';
import { formatMinutes } from '@/utils/estimate';
import { formatSize } from '@/utils/fileSize';

// The facts about an object. What goes with a deleted or archived one is in ApprovalSubjectFate.
export default function ApprovalSubjectMeta({
  card,
  effect,
}: {
  card: ApprovalSubjectCard;
  effect: ApprovalSubject['effect'];
}) {
  const tCommon = useTranslations('common');
  const counted = useSubjectCounts();
  const { state, place, start, end, progress, minutes, bytes, isOwner, contents = [] } = card;
  const parts: ReactNode[] = [
    state?.name,
    isOwner && tCommon('owner'),
    place,
    minutes != null && formatMinutes(minutes),
    bytes != null && formatSize(bytes),
    (start || end) && (
      <span className="inline-flex items-center gap-1.5">
        <CalendarClock className="size-3.5 shrink-0 text-subtle-foreground" />
        {[start, end].flatMap((date) => (date ? formatShortDate(date) : [])).join(' – ')}
      </span>
    ),
    progress && progress.total > 0 && <ProgressBar progress={progress} />,
    ...(effect === 'change' ? contents.map(counted) : []),
  ].filter(Boolean);

  if (parts.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-y-0.5 text-[13px] leading-5 text-muted-foreground">
      {parts.map((part, at) => (
        <span
          key={at}
          dir="auto"
          className="inline-flex min-w-0 items-center break-words not-first:before:mx-1.5 not-first:before:text-subtle-foreground not-first:before:content-['·']"
        >
          {part}
        </span>
      ))}
    </span>
  );
}
