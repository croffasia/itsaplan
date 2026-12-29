import { type WorkItemsViewProps } from '@/utils/project';
import { BulkSelection } from '../shared/BulkSelection';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import FlatBoard from './FlatBoard';
import SwimlaneBoard from './SwimlaneBoard';

// The project has two layouts: a flat set of columns, or — when a sub-group
// (swimlane) field is set — the same columns split into horizontal swimlanes.
// Both share one multi-select.
export default function KanbanBoard(props: WorkItemsViewProps) {
  if (props.project.issues.length === 0 && !props.settings.showEmptyGroups) {
    return (
      <WorkItemsEmpty filters={props.filters} readOnly={props.readOnly} scoped={props.scoped} />
    );
  }

  return (
    <BulkSelection project={props.project} issues={props.project.issues} readOnly={props.readOnly}>
      {props.settings.subgroup === 'none' ? <FlatBoard {...props} /> : <SwimlaneBoard {...props} />}
    </BulkSelection>
  );
}
