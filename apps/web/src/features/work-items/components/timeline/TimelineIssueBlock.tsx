import { DropHighlight } from '../shared/DropHighlight';
import { DropLine } from '../shared/DropLine';
import { SubtaskFoldProvider, useSubtaskFold } from '../../context/useSubtasks';
import { useRowDrop } from '../../hooks/useRowDrop';

// An issue's rows on the timeline — its own row plus the subtask and link
// sub-rows under it — as one drop target (useRowDrop), so the sub-rows are not a gap
// the drop falls through.
export function TimelineIssueBlock({
  issueId,
  section,
  disabled,
  onDrop,
  children,
}: {
  issueId: number;
  // The section a drop on the block goes to; null where it lands before the block.
  section: string | null;
  disabled: boolean;
  onDrop: (issueIds: number[]) => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, insertsHere, inSection } = useRowDrop({ issueId, section, disabled, onDrop });
  // The subtask fold belongs to the block rather than to either row: the chevron is
  // on the issue row and the rows it folds are its siblings.
  const fold = useSubtaskFold();
  return (
    <div ref={setNodeRef} className="relative">
      {insertsHere && <DropLine className="top-0 z-20" />}
      <SubtaskFoldProvider value={fold}>{children}</SubtaskFoldProvider>
      {inSection && <DropHighlight />}
    </div>
  );
}
