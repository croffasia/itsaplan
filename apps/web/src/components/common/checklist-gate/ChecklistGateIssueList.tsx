import { useTranslations } from 'next-intl';
import type { ChecklistGate } from '@/lib/api/endpoints/checklists';
import { cn } from '@/lib/utils';

// The issues the dialog holds back, when there are several: each with how many of its
// items are left, or Ready once they are all ticked. Picks the one shown beside it.
export default function ChecklistGateIssueList({
  issues,
  leftOf,
  selectedId,
  onSelect,
}: {
  issues: ChecklistGate['issues'];
  leftOf: (issue: ChecklistGate['issues'][number]) => number;
  selectedId: number;
  onSelect: (id: number) => void;
}) {
  const t = useTranslations('common.checklistGate');

  return (
    <div className="flex w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-e border-border p-2">
      {issues.map((issue) => {
        const left = leftOf(issue);
        const selected = issue.id === selectedId;
        return (
          <button
            key={issue.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(issue.id)}
            className={cn(
              'flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-start outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected && 'bg-accent hover:bg-accent',
            )}
          >
            <span className="flex items-center gap-2 text-xs">
              <span className="whitespace-nowrap text-muted-foreground tabular-nums" dir="ltr">
                {issue.identifier}
              </span>
              <span className="flex-1" />
              {left === 0 ? (
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  {t('ready')}
                </span>
              ) : (
                <span className="text-muted-foreground tabular-nums">
                  {t('issueLeft', { count: left })}
                </span>
              )}
            </span>
            <span className="truncate text-sm" dir="auto">
              {issue.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}
