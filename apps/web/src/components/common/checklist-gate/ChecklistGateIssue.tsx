import type { ChecklistGate } from '@/lib/api/endpoints/checklists';
import ChecklistGateChecklist from './ChecklistGateChecklist';

// Past this many open items every checklist after the first starts folded, so a long
// list does not push the buttons out of view.
const OPEN_ITEMS_UNFOLDED = 8;

// The unfinished checklists of one issue the dialog holds back.
export default function ChecklistGateIssue({
  issue,
  ticked,
  onToggle,
}: {
  issue: ChecklistGate['issues'][number];
  ticked: Set<number>;
  onToggle: (itemId: number, done: boolean) => void;
}) {
  const openItems = issue.checklists.reduce(
    (sum, list) => sum + list.items.filter((item) => !item.done).length,
    0,
  );

  return (
    <div className="flex flex-col gap-0.5">
      {issue.checklists.map((checklist, index) => (
        <ChecklistGateChecklist
          key={checklist.id}
          checklist={checklist}
          ticked={ticked}
          onToggle={onToggle}
          defaultOpen={index === 0 || openItems <= OPEN_ITEMS_UNFOLDED}
        />
      ))}
    </div>
  );
}
