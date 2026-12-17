import type { ChecklistGate } from '@/lib/api/endpoints/checklists';
import ChecklistGateIssue from './ChecklistGateIssue';
import ChecklistGateIssueList from './ChecklistGateIssueList';

type GateIssue = ChecklistGate['issues'][number];

// The body of the dialog for several issues: the issues on one side, the checklists of
// the one picked on the other, so items of different issues never run together.
export default function ChecklistGatePanes({
  issues,
  leftOf,
  selected,
  onSelect,
  ticked,
  onToggle,
}: {
  issues: GateIssue[];
  leftOf: (issue: GateIssue) => number;
  selected: GateIssue;
  onSelect: (id: number) => void;
  ticked: Set<number>;
  onToggle: (itemId: number, done: boolean) => void;
}) {
  return (
    <div className="flex h-80 border-t border-border">
      <ChecklistGateIssueList
        issues={issues}
        leftOf={leftOf}
        selectedId={selected.id}
        onSelect={onSelect}
      />
      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <div className="flex min-w-0 items-baseline gap-2 px-2 pb-2">
          <span
            className="shrink-0 text-sm whitespace-nowrap text-muted-foreground tabular-nums"
            dir="ltr"
          >
            {selected.identifier}
          </span>
          <span className="truncate text-sm font-medium" dir="auto">
            {selected.title}
          </span>
        </div>
        <ChecklistGateIssue
          key={selected.id}
          issue={selected}
          ticked={ticked}
          onToggle={onToggle}
        />
      </div>
    </div>
  );
}
