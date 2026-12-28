import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue, IssuePatch } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { projectOfIssue } from '@/utils/mergedProjects';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { useScaffold } from '../../hooks/useScaffold';
import { columnKey } from '../../utils/table';
import { type TimelineColumn } from '../../utils/timeline';
import { EditableBuiltinCell } from '../shared/EditableBuiltinCell';
import { EditableCustomCell } from '../shared/EditableCustomCell';
import { TimelineBuiltinValue } from './TimelineBuiltinValue';

// The property cells of one timeline row, after its title. They sit outside the
// title, which drags the row and opens the issue, so an edit in a cell does neither.
export function TimelineCells({
  project,
  issue,
  maps,
  columns,
  readOnly,
}: {
  project: ProjectDetail;
  issue: Issue;
  maps: Maps;
  columns: TimelineColumn[];
  readOnly: boolean;
}) {
  // On a board the cells edit the issue in its own project.
  const own = projectOfIssue(project, issue.projectId);
  const scaffold = useScaffold(own);
  // Only `mutate` keeps its identity between renders, and the cells take it.
  const { mutate: updateIssue } = useUpdateIssue(own.project.ref);
  const { mutate: setFieldValue } = useSetFieldValue(own.project.ref);
  const patch = (fields: IssuePatch) => updateIssue({ id: issue.id, patch: fields });

  return (
    <IssueProjectProvider project={own}>
      {columns.map(({ column, width }) => (
        <div
          key={columnKey(column)}
          className="grid shrink-0 items-center overflow-hidden px-1.5"
          style={{ width }}
        >
          {column.kind === 'builtin' ? (
            <EditableBuiltinCell
              column={column.col}
              issue={issue}
              project={scaffold}
              readOnly={readOnly}
              onPatch={patch}
            >
              <TimelineBuiltinValue column={column.col} issue={issue} maps={maps} />
            </EditableBuiltinCell>
          ) : (
            <EditableCustomCell
              field={column.field}
              issue={issue}
              project={scaffold}
              maps={maps}
              readOnly={readOnly}
              onChange={(value) =>
                setFieldValue({ issueId: issue.id, fieldId: column.field.id, value })
              }
            />
          )}
        </div>
      ))}
    </IssueProjectProvider>
  );
}
