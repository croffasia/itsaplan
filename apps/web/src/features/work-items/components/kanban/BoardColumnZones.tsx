import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueGroup } from '@/utils/project';
import { useMoveToProject } from '../../context/useMoveToProject';
import { useProjectZones, zonePrefix } from '../../hooks/useProjectZones';
import { columnWipState, wipAllows, wipRefusal } from '../../utils/wipLimit';
import { BoardColumnZone } from './BoardColumnZone';

// On a board, the drop zones that cover a status column while a card is dragged, one per
// project (see useProjectZones). A drop on the card's own project appends it to the column
// there; a drop on another project asks to move the card to it. Each zone shows the limit
// of its project's column and takes no card past a hard one. Apart from the column, so
// the start and the end of a drag render the zones and not the column's cards.
export function BoardColumnZones({
  project,
  group,
  shown,
  boardIssues,
  columnCounts,
  onDropOwn,
}: {
  project: ProjectDetail;
  group: IssueGroup;
  // False while the column is off screen. The component stays mounted then, so it knows
  // of the drag when the board scrolls the column in.
  shown: boolean;
  boardIssues: BoardIssue[];
  columnCounts: Map<number, number>;
  onDropOwn: (issueIds: number[]) => void;
}) {
  const split = useProjectZones(project, group);
  const move = useMoveToProject();
  if (!split || !shown) return null;

  return (
    <div
      data-board-drop-layer=""
      className="absolute inset-0 z-10 flex flex-col gap-2 overflow-y-auto rounded-md bg-kanban-column"
    >
      {split.zones.map((zone) => {
        const wip = columnWipState(zone.project.columns, zone.columnId, columnCounts);
        // A move to another project carries the grabbed card alone.
        const closed = zone.own
          ? wipRefusal(project, group.assign, split.ids, boardIssues, columnCounts) != null
          : !wipAllows(wip, 1);
        return (
          <BoardColumnZone
            key={zone.project.project.id}
            id={`${zonePrefix(group)}${zone.project.project.id}`}
            projectKey={zone.project.project.key}
            name={zone.project.project.name}
            own={zone.own}
            wip={wip}
            closed={closed}
            onDrop={(ids) =>
              zone.own
                ? onDropOwn(ids)
                : move?.request({
                    own: split.own,
                    issue: split.issue,
                    target: zone.project,
                    columnId: zone.columnId,
                  })
            }
          />
        );
      })}
    </div>
  );
}
