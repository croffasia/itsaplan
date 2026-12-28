'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DiscussionKind, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { cn } from '@/lib/utils';
import DiscussionEvent from './DiscussionEvent';

// Changes of the same kind by the same person in a row, oldest first: the latest line, with a
// button that opens the earlier ones above it.
export default function DiscussionEventRun({
  kind,
  run,
  onShowChanges,
}: {
  kind: DiscussionKind;
  run: DiscussionMessage[];
  onShowChanges?: (message: DiscussionMessage) => void;
}) {
  const t = useTranslations('issue');
  const [open, setOpen] = useState(false);
  const latest = run[run.length - 1];
  const earlier = run.slice(0, -1);
  if (earlier.length === 0)
    return <DiscussionEvent kind={kind} message={latest} onShowChanges={onShowChanges} />;

  return (
    <>
      {open &&
        earlier.map((message) => (
          <DiscussionEvent
            key={message.id}
            kind={kind}
            message={message}
            nested
            onShowChanges={onShowChanges}
          />
        ))}
      <DiscussionEvent
        kind={kind}
        message={latest}
        onShowChanges={onShowChanges}
        trailing={
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('feedRunToggle')}
            onClick={() => setOpen((prev) => !prev)}
            className="ms-1.5 inline-flex items-center gap-0.5 rounded px-1 text-xs text-muted-foreground tabular-nums hover:bg-accent hover:text-foreground"
          >
            +{earlier.length}
            <ChevronDown className={cn('size-3 transition-transform', open && 'rotate-180')} />
          </button>
        }
      />
    </>
  );
}
