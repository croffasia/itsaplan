import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { parentLanes } from '../../utils/parentLanes';
import { sortIssues, type WorkItemsViewProps } from '@/utils/project';
import { BulkSelection } from '../shared/BulkSelection';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import FlatBoard from './FlatBoard';
import SwimlaneBoard from './SwimlaneBoard';

// The project has two layouts: a flat set of columns, or — when a sub-group
// (swimlane) field is set — the same columns split into horizontal swimlanes.
// Both share one multi-select.
export default function KanbanBoard({
  parentIssues,
  completedCycle,
  ...props
}: WorkItemsViewProps & {
  parentIssues?: BoardIssue[];
  completedCycle?: boolean;
}) {
  if (props.project.issues.length === 0 && !props.settings.showEmptyGroups) {
    return (
      <WorkItemsEmpty filters={props.filters} readOnly={props.readOnly} scoped={props.scoped} />
    );
  }

  const { project, settings } = props;
  const parents =
    parentIssues &&
    parentLanes(
      sortIssues(project.issues, settings.sort, project, settings.statusOrder),
      parentIssues,
      project.merged &&
        new Set(
          project.merged.projects
            .filter((p) => !p.project.subtasksEnabled)
            .map((p) => p.project.id),
        ),
    );
  const cards = parents ? parents.flatMap((lane) => lane.issues) : project.issues;
  return (
    <BulkSelection project={project} issues={cards} readOnly={props.readOnly}>
      {!parents && settings.subgroup === 'none' ? (
        <FlatBoard {...props} />
      ) : (
        <SwimlaneBoard {...props} parents={parents} completedCycle={completedCycle} />
      )}
    </BulkSelection>
  );
}
