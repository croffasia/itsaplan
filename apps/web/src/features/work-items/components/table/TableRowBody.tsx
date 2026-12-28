import { memo } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue, IssuePatch } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { projectOfIssue } from '@/utils/mergedProjects';
import { cn } from '@/lib/utils';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { EditableBuiltinCell } from '../shared/EditableBuiltinCell';
import { EditableCustomCell } from '../shared/EditableCustomCell';
import { useImagePreview } from '../../context/useImagePreview';
import { IssueImagePreview } from '../shared/IssueImagePreview';
import { IssueIdentifier } from '../shared/IssueIdentifier';
import { SubtaskProgress } from '../shared/SubtaskProgress';
import { useSubtaskFold } from '../../context/useSubtasks';
import { useScaffold } from '../../hooks/useScaffold';
import { columnKey, type OrderedColumn } from '../../utils/table';
import { TableBuiltinCell } from './TableBuiltinCell';
import { TableRowLinks } from './TableRowLinks';
import { TableRowSubtasks } from './TableRowSubtasks';

// What a table row holds: the title, the property cells and the sub-rows of its
// subtasks and links, as children of the row's grid.
// Memoized because TableRow renders again each time a drag moves onto another row.
export const TableRowBody = memo(function TableRowBody({
  project,
  issue,
  orderedColumns,
  maps,
  showSource,
  showId,
  readOnly,
  onOpenIssue,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  orderedColumns: OrderedColumn[];
  maps: Maps;
  showSource: boolean;
  showId: boolean;
  // The cells only show values.
  readOnly: boolean;
  // Opens this issue, or a linked one from a sub-row.
  onOpenIssue: (id: number) => void;
}) {
  const preview = useImagePreview(issue);
  const subtasks = useSubtaskFold();
  // On a board the cells edit the issue in its own project.
  const own = projectOfIssue(project, issue.projectId);
  const scaffold = useScaffold(own);
  // Only `mutate` keeps its identity between renders, and the cells take it.
  const { mutate: updateIssue } = useUpdateIssue(own.project.ref);
  const { mutate: setFieldValue } = useSetFieldValue(own.project.ref);
  const patch = (fields: IssuePatch) => updateIssue({ id: issue.id, patch: fields });
  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        {showSource && issue.source && <ActorSourceIcon source={issue.source} />}
        {showId && (
          <IssueIdentifier
            issue={issue}
            className="text-xs text-subtle-foreground tabular-nums"
            onOpenAncestor={onOpenIssue}
          />
        )}
        {preview && <IssueImagePreview key={preview} src={preview} thumbnail />}
        <span
          dir="auto"
          className={cn(
            'truncate',
            maps.columnById.get(issue.columnId)?.stateType === 'completed'
              ? 'text-muted-foreground'
              : 'text-foreground',
          )}
        >
          {issue.title}
        </span>
        <SubtaskProgress
          issueId={issue.id}
          maps={maps}
          open={subtasks.open}
          onToggle={subtasks.toggle}
        />
      </div>

      <IssueProjectProvider project={own}>
        {orderedColumns.map((c) =>
          c.kind === 'builtin' ? (
            <EditableBuiltinCell
              key={columnKey(c)}
              column={c.col}
              issue={issue}
              project={scaffold}
              readOnly={readOnly}
              onPatch={patch}
            >
              <TableBuiltinCell column={c.col} issue={issue} maps={maps} />
            </EditableBuiltinCell>
          ) : (
            <EditableCustomCell
              key={columnKey(c)}
              field={c.field}
              issue={issue}
              project={scaffold}
              maps={maps}
              readOnly={readOnly}
              onChange={(value) => setFieldValue({ issueId: issue.id, fieldId: c.field.id, value })}
            />
          ),
        )}
      </IssueProjectProvider>

      {subtasks.open && (
        <TableRowSubtasks
          issueId={issue.id}
          maps={maps}
          showSource={showSource}
          onOpenIssue={onOpenIssue}
        />
      )}
      <TableRowLinks
        links={issue.links}
        maps={maps}
        showSource={showSource}
        onOpenIssue={onOpenIssue}
      />
    </>
  );
});
