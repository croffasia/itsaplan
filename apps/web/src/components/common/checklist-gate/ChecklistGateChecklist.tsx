import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Checklist } from '@/lib/api/endpoints/checklists';
import { Checkbox } from '@/components/ui/checkbox';
import ProgressBar from '@/components/common/ProgressBar';
import { cn } from '@/lib/utils';

// One checklist in the dialog: a header that folds it, with its progress, and its open
// items to tick. Items done before the dialog opened only count toward the progress;
// one ticked here stays in the list, struck through, so it can be unticked.
export default function ChecklistGateChecklist({
  checklist,
  ticked,
  onToggle,
  defaultOpen,
}: {
  checklist: Checklist;
  ticked: Set<number>;
  onToggle: (itemId: number, done: boolean) => void;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const done = checklist.items.filter((item) => item.done || ticked.has(item.id)).length;

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-sm font-medium outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ChevronRight
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform rtl:-scale-x-100',
            open && 'rotate-90 rtl:scale-x-100',
          )}
        />
        <span className="min-w-0 flex-1 truncate" dir="auto">
          {checklist.title}
        </span>
        <ProgressBar progress={{ completed: done, canceled: 0, total: checklist.items.length }} />
      </button>
      {open && (
        <div className="ps-5">
          {checklist.items
            .filter((item) => !item.done)
            .map((item) => {
              const checked = ticked.has(item.id);
              return (
                <label
                  key={item.id}
                  className="flex min-h-8 cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/50"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(value) => onToggle(item.id, value === true)}
                    className="mt-0.5"
                  />
                  <span
                    dir="auto"
                    className={cn('text-sm', checked && 'text-muted-foreground line-through')}
                  >
                    {item.content}
                  </span>
                </label>
              );
            })}
        </div>
      )}
    </div>
  );
}
