import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ChecklistGate } from '@/lib/api/endpoints/checklists';
import type { Column } from '@/lib/api/endpoints/columns';
import { useCompleteIssues } from '@/services/issues.service';
import Modal from '@/components/common/overlay/Modal';
import ChecklistGateIssue from './ChecklistGateIssue';
import ChecklistGatePanes from './ChecklistGatePanes';
import ChecklistGateFooter from './ChecklistGateFooter';

type GateIssue = ChecklistGate['issues'][number];

// A move into a completed column the project's rule on closed checklists refused. It
// lists the open items of each issue held back, lets the person tick them, and makes the
// move again with the ticks: the API ticks first and checks again, so an item added
// meanwhile reopens the dialog.
export default function ChecklistGateModal({
  gate,
  column,
  projectKey,
  onMoved,
  onClose,
}: {
  gate: ChecklistGate;
  column: Column;
  projectKey: string;
  onMoved?: (ids: number[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('common.checklistGate');
  const complete = useCompleteIssues(projectKey);
  const [ticked, setTicked] = useState<Set<number>>(() => new Set());
  const [selectedId, setSelectedId] = useState(gate.issues[0].id);

  const toggle = (itemId: number, done: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (done) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  const leftOf = (issue: GateIssue) =>
    issue.checklists.reduce(
      (sum, list) => sum + list.items.filter((item) => !item.done && !ticked.has(item.id)).length,
      0,
    );

  const left = gate.issues.reduce((sum, issue) => sum + leftOf(issue), 0);
  const readyIds = [
    ...gate.readyIds,
    ...gate.issues.filter((issue) => leftOf(issue) === 0).map((issue) => issue.id),
  ];
  const several = gate.issues.length > 1;
  const selected = gate.issues.find((issue) => issue.id === selectedId) ?? gate.issues[0];

  function move(ids: number[]) {
    const moving = new Set(ids);
    const itemIds = gate.issues
      .filter((issue) => moving.has(issue.id))
      .flatMap((issue) => issue.checklists.flatMap((list) => list.items))
      .filter((item) => ticked.has(item.id))
      .map((item) => item.id);
    complete.mutate(
      { ids, columnId: column.id, itemIds },
      {
        onSuccess: () => {
          onClose();
          onMoved?.(ids);
        },
      },
    );
  }

  return (
    <Modal
      title={t('title', { column: column.name })}
      description={several ? t('ruleMany') : t('rule')}
      onClose={onClose}
      wide={several}
      flush
      footer={
        <ChecklistGateFooter
          left={left}
          total={gate.issues.length + gate.readyIds.length}
          readyCount={readyIds.length}
          columnName={column.name}
          busy={complete.isPending}
          onCancel={onClose}
          onMoveReady={() => move(readyIds)}
          onMoveAll={() => move([...gate.readyIds, ...gate.issues.map((issue) => issue.id)])}
        />
      }
    >
      {several ? (
        <ChecklistGatePanes
          issues={gate.issues}
          leftOf={leftOf}
          selected={selected}
          onSelect={setSelectedId}
          ticked={ticked}
          onToggle={toggle}
        />
      ) : (
        <div className="flex flex-col gap-2 px-4 pb-3">
          <div className="mx-2 flex min-w-0 items-baseline gap-2 rounded-md bg-muted/60 px-2.5 py-2 text-sm">
            <span
              className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums"
              dir="ltr"
            >
              {selected.identifier}
            </span>
            <span className="truncate" dir="auto">
              {selected.title}
            </span>
          </div>
          <ChecklistGateIssue issue={selected} ticked={ticked} onToggle={toggle} />
        </div>
      )}
    </Modal>
  );
}
