import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueGroup } from '@/utils/project';
import { useMoveToProject } from '../../context/useMoveToProject';
import { useProjectZones, zonePrefix } from '../../hooks/useProjectZones';
import { BoardColumnZone } from './BoardColumnZone';

// On a board, the drop zones that cover a status column while a card is dragged, one per
// project (see useProjectZones). A drop on the card's own project appends it to the column
// there; a drop on another project asks to move the card to it. Apart from the column, so
// the start and the end of a drag render the zones and not the column's cards.
export function BoardColumnZones({
  project,
  group,
  shown,
  onDropOwn,
}: {
  project: ProjectDetail;
  group: IssueGroup;
  // False while the column is off screen. The component stays mounted then, so it knows
  // of the drag when the board scrolls the column in.
  shown: boolean;
  onDropOwn: (issueIds: number[]) => void;
}) {
  const split = useProjectZones(project, group);
  const move = useMoveToProject();
  if (!split || !shown) return null;

  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-2 overflow-y-auto rounded-md bg-kanban-column">
      {split.zones.map((zone) => (
        <BoardColumnZone
          key={zone.project.project.id}
          id={`${zonePrefix(group)}${zone.project.project.id}`}
          projectKey={zone.project.project.key}
          name={zone.project.project.name}
          own={zone.own}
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
      ))}
    </div>
  );
}
