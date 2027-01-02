import { useState } from 'react';
import { useIconHover } from '@animateicons/react';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { NewIssueDefaults } from '@/utils/project';
import { cn } from '@/lib/utils';
import { ADD_H } from '../../utils/timeline';
import { QuickAddInput } from '../shared/QuickAddInput';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import type { QuickAddDraft } from '../../utils/quickAddProject';

// The last row of a section: the add control in the sticky label column, and an
// empty day track so the gridlines run on.
export function TimelineQuickAdd({
  indented,
  track,
  defaults,
  onAdd,
}: {
  indented: boolean;
  track: TimelineTrack;
  // What the section puts on a new issue.
  defaults: NewIssueDefaults;
  onAdd: (draft: QuickAddDraft) => Promise<void>;
}) {
  const t = useTranslations('workItems');
  const { ref, triggerProps } = useIconHover();
  const [open, setOpen] = useState(false);

  return (
    <TimelineRowShell
      track={track}
      height={ADD_H}
      labelClassName={cn('items-center pe-3', indented ? 'ps-7' : 'ps-3')}
      label={
        open ? (
          <QuickAddInput
            onAdd={onAdd}
            onClose={() => setOpen(false)}
            className="h-6 md:text-sm"
            defaults={defaults}
          />
        ) : (
          <button
            type="button"
            {...triggerProps}
            onClick={() => setOpen(true)}
            className="flex items-center gap-1.5 text-xs text-subtle-foreground transition-colors hover:text-foreground"
          >
            <PlusIcon ref={ref} size={12} />
            {t('addWorkItem')}
          </button>
        )
      }
    />
  );
}
