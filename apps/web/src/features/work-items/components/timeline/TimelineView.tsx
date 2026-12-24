import { DndContext } from '@dnd-kit/core';
import {
  buildMaps,
  groupDefaults,
  issueColor,
  type GroupAssign,
  type WorkItemsViewProps,
} from '@/utils/project';
import { canOnIssue } from '@/utils/mergedProjects';
import { usePermissions } from '@/hooks/usePermissions';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { SCALE_DAY_W } from '@/utils/timelineTrack';
import { TimelineBoard, type TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { useIssueReorder } from '../../hooks/useIssueReorder';
import { useQuickCreate } from '../../hooks/useQuickCreate';
import { wipAllows, wipStateFor } from '../../utils/wipLimit';
import {
  buildTimeline,
  labelWidthKey,
  timelineColumns,
  timelinePinnedRow,
  timelineRowHeight,
  timelineRowKey,
  type TimelineRow,
} from '../../utils/timeline';
import { BulkSelection } from '../shared/BulkSelection';
import { IssueDragOverlay } from '../shared/IssueDragOverlay';
import { TimelineColumnHeader } from './TimelineColumnHeader';
import { TimelineGroupRow } from './TimelineGroupRow';
import { TimelineSubgroupRow } from './TimelineSubgroupRow';
import { TimelineIssueBlock } from './TimelineIssueBlock';
import { TimelineIssueRow } from './TimelineIssueRow';
import { TimelineLinkRows } from './TimelineLinkRows';
import { TimelineQuickAdd } from './TimelineQuickAdd';
import { TimelineSubtaskRows } from './TimelineSubtaskRows';

interface TimelineViewProps extends WorkItemsViewProps {
  collapsedGroups: Set<string>;
  onToggleGroup: (groupKey: string) => void;
  onToggleSubgroup: (key: string, count: number) => void;
  // The saved view the timeline is open on, which scopes the label width. Absent
  // where there are no view tabs (an initiative's issues, a public share).
  viewId?: number | null;
}

export default function TimelineView({
  project,
  filters,
  customFields,
  settings,
  onOpenIssue,
  newIssueDefaults,
  columnCounts,
  collapsedGroups,
  onToggleGroup,
  onToggleSubgroup,
  viewId,
  readOnly,
}: TimelineViewProps) {
  const { can } = usePermissions(project);
  const groupLabels = useGroupLabels();
  const barsReadOnly = readOnly || !can('work_items', 'edit');
  const maps = buildMaps(project);
  const reorder = useIssueReorder({
    project,
    sort: settings.sort,
    columnCounts,
    readOnly: barsReadOnly,
  });
  const quickCreate = useQuickCreate(project);
  const canCreate = !readOnly && can('work_items', 'create');
  const canAddTo = (assign: GroupAssign | null) =>
    canCreate && wipAllows(wipStateFor(assign, project.columns, columnCounts), 1);
  const columns = timelineColumns(settings.properties, customFields);
  const subgrouped = settings.group !== 'none' && settings.subgroup !== 'none';
  const { rows, range } = buildTimeline({
    project,
    filters,
    group: settings.group,
    subgroup: settings.subgroup,
    sort: settings.sort,
    groupLabels,
    showEmptyGroups: settings.showEmptyGroups,
    separateGroups: settings.separateGroups,
    collapsedGroups,
    canAddTo,
  });
  usePublishIssueOrder(rows.flatMap((row) => (row.kind === 'issue' ? [row.issue.id] : [])));

  function renderRow(row: TimelineRow, track: TimelineTrack) {
    const shown = track.narrow ? [] : columns;
    if (row.kind === 'group') {
      return (
        <TimelineGroupRow
          group={row.group}
          count={row.count}
          collapsed={row.collapsed}
          aggregateRect={
            row.aggregateSpan
              ? track.spanToRect(row.aggregateSpan.start, row.aggregateSpan.end)
              : null
          }
          track={track}
          disabled={subgrouped && !row.collapsed}
          onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.bucket.length)}
          onToggle={() => onToggleGroup(row.group.key)}
          selectIds={readOnly ? null : row.bucket.map((i) => i.id)}
        />
      );
    }

    if (row.kind === 'subgroup') {
      return (
        <TimelineSubgroupRow
          sub={row.sub}
          groupKey={row.groupKey}
          gap={row.gap}
          count={row.count}
          collapsed={row.collapsed}
          aggregateRect={
            row.aggregateSpan
              ? track.spanToRect(row.aggregateSpan.start, row.aggregateSpan.end)
              : null
          }
          track={track}
          onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.bucket.length)}
          onToggle={() => onToggleSubgroup(row.groupKey, row.count)}
        />
      );
    }

    if (row.kind === 'add') {
      return (
        <TimelineQuickAdd
          indented={subgrouped}
          track={track}
          defaults={groupDefaults(row.assign)}
          onAdd={async (title) => {
            await quickCreate({ ...newIssueDefaults, ...groupDefaults(row.assign), title });
          }}
        />
      );
    }

    const { issue, span } = row;
    const rowReadOnly = barsReadOnly || !canOnIssue(project, issue, 'edit');
    return (
      <TimelineIssueBlock
        issueId={issue.id}
        disabled={!reorder.manualOrder || rowReadOnly}
        onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.index)}
      >
        <TimelineIssueRow
          project={project}
          issue={issue}
          maps={maps}
          span={span}
          color={issueColor(issue, maps)}
          indented={subgrouped}
          columns={shown}
          track={track}
          readOnly={rowReadOnly}
          selectable={!readOnly}
          onOpen={onOpenIssue}
        />
        <TimelineSubtaskRows
          project={project}
          issueId={issue.id}
          indented={subgrouped}
          maps={maps}
          columns={shown}
          readOnly={rowReadOnly}
          track={track}
          onOpen={onOpenIssue}
        />
        <TimelineLinkRows
          project={project}
          links={issue.links}
          indented={subgrouped}
          maps={maps}
          columns={shown}
          readOnly={rowReadOnly}
          track={track}
          onOpen={onOpenIssue}
        />
      </TimelineIssueBlock>
    );
  }

  return (
    <BulkSelection project={project} issues={project.issues} readOnly={readOnly}>
      <DndContext
        sensors={reorder.sensors}
        collisionDetection={reorder.collisionDetection}
        onDragStart={reorder.onDragStart}
        onDragEnd={reorder.onDragEnd}
      >
        <TimelineBoard
          rows={rows}
          rowKey={timelineRowKey}
          rowHeight={timelineRowHeight}
          pinnedRow={timelinePinnedRow}
          renderRow={renderRow}
          range={range}
          dayW={SCALE_DAY_W[settings.timelineScale]}
          labelWidthKey={labelWidthKey(project.project.key, viewId ?? null)}
          columnsW={columns.reduce((sum, c) => sum + c.width, 0)}
          corner={columns.length > 0 && <TimelineColumnHeader columns={columns} />}
          className="h-full"
        />

        <IssueDragOverlay issues={project.issues} />
      </DndContext>
    </BulkSelection>
  );
}
