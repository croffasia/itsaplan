import { useState } from 'react';
import { useIconHover } from '@animateicons/react';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { NewIssueDefaults } from '@/utils/project';
import { cn } from '@/lib/utils';
import { QuickAddInput } from '../shared/QuickAddInput';
import type { QuickAddDraft } from '../../utils/quickAddProject';

// The last row of a section. Its title input sits in the title column.
export function TableQuickAdd({
  indented,
  gridTemplate,
  defaults,
  onAdd,
}: {
  indented: boolean;
  gridTemplate: string;
  // What the section puts on a new issue.
  defaults: NewIssueDefaults;
  onAdd: (draft: QuickAddDraft) => Promise<void>;
}) {
  const t = useTranslations('workItems');
  const { ref, triggerProps } = useIconHover();
  const [open, setOpen] = useState(false);
  const rowFrame = cn('border-b border-divider pe-4', indented ? 'ps-9' : 'ps-4');

  if (open) {
    return (
      <div
        className={cn('grid gap-3 py-0.5', rowFrame)}
        style={{ gridTemplateColumns: gridTemplate }}
      >
        <QuickAddInput
          onAdd={onAdd}
          onClose={() => setOpen(false)}
          className="h-6 md:text-sm"
          defaults={defaults}
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      {...triggerProps}
      onClick={() => setOpen(true)}
      className={cn(
        'flex w-full items-center gap-1.5 py-1.5 text-xs text-subtle-foreground transition-colors hover:bg-accent/40 hover:text-foreground',
        rowFrame,
      )}
    >
      <PlusIcon ref={ref} size={12} />
      {t('addWorkItem')}
    </button>
  );
}
