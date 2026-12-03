import { useRef, useState } from 'react';
import { DndContext } from '@dnd-kit/core';
import {
  buildMaps,
  groupDefaults,
  issueColor,
  type GroupAssign,
  type WorkItemsViewProps,
} from '@/utils/project';
import { usePermissions } from '@/hooks/usePermissions';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { useElementWidth } from '@/hooks/useElementWidth';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { LABEL_MAX_W, LABEL_MIN_W, LABEL_NARROW_W, LABEL_W } from '@/utils/timelineTrack';
import { TimelineHeader } from '@/components/common/timeline/TimelineHeader';
import { TimelineLabelResizer } from '@/components/common/timeline/TimelineLabelResizer';
import { useTimelineDrag } from '../../hooks/useTimelineDrag';
import { useIssueReorder } from '../../hooks/useIssueReorder';
import { useQuickCreate } from '../../hooks/useQuickCreate';
import { wipAllows, wipStateFor } from '../../utils/wipLimit';
import {
  buildTimeline,
  labelWidthKey,
  SCALE_DAY_W,
  timelineColumns,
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
import { TimelineRows } from './TimelineRows';
import { TimelineSubtaskRows } from './TimelineSubtaskRows';

interface TimelineViewProps extends WorkItemsViewProps {
  collapsedGroups?: Set<string>;
  onToggleGroup?: (groupKey: string) => void;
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
  viewId,
  readOnly,
}: TimelineViewProps) {
  const { can } = usePermissions(project);
  const groupLabels = useGroupLabels();
  const barsReadOnly = readOnly || !can('work_items', 'edit');
  const [localCollapsedGroups, setLocalCollapsedGroups] = useState<Set<string>>(new Set());
  const activeCollapsedGroups = collapsedGroups ?? localCollapsedGroups;
  const toggleGroup =
    onToggleGroup ??
    ((groupKey: string) => {
      setLocalCollapsedGroups((current) => {
        const next = new Set(current);
        if (next.has(groupKey)) next.delete(groupKey);
        else next.add(groupKey);
        return next;
      });
    });
  const DAY_W = SCALE_DAY_W[settings.timelineScale];
  const { width: titleWidth, setWidth: setTitleWidth } = usePersistedWidth(
    labelWidthKey(project.project.key, viewId ?? null),
    LABEL_W,
    LABEL_MIN_W,
    LABEL_MAX_W,
  );
  const maps = buildMaps(project);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { preview, beginDrag } = useTimelineDrag({ project, dayW: DAY_W, onOpenIssue });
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
  // Width of the scroll area, so the track can extend with trailing days until it
  // fills the viewport instead of leaving empty space on the right.
  const viewportW = useElementWidth(scrollRef);

  // Narrow the sticky label column on small screens so the day track is usable;
  // on wider ones the title takes the width the grip was dragged to and the
  // property columns follow it.
  const narrow = viewportW < 640;
  const titleW = narrow ? LABEL_NARROW_W : titleWidth;
  const columns = narrow ? [] : timelineColumns(settings.properties, customFields);
  const labelW = titleW + columns.reduce((sum, c) => sum + c.width, 0);
  const subgrouped = settings.group !== 'none' && settings.subgroup !== 'none';
  const { rows, days, months, trackWidth, todayLeft, todayInRange, dayLines, spanToRect } =
    buildTimeline({
      project,
      filters,
      group: settings.group,
      subgroup: settings.subgroup,
      sort: settings.sort,
      groupLabels,
      showEmptyGroups: settings.showEmptyGroups,
      collapsedGroups: activeCollapsedGroups,
      canAddTo,
      viewportW,
      labelW,
      dayW: DAY_W,
    });

  function renderRow(row: TimelineRow) {
    if (row.kind === 'group') {
      return (
        <TimelineGroupRow
          group={row.group}
          count={row.count}
          collapsed={row.collapsed}
          aggregateRect={
            row.aggregateSpan ? spanToRect(row.aggregateSpan.start, row.aggregateSpan.end) : null
          }
          labelW={labelW}
          trackWidth={trackWidth}
          disabled={subgrouped && !row.collapsed}
          onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.bucket.length)}
          onToggle={() => toggleGroup(row.group.key)}
          selectIds={readOnly ? null : row.bucket.map((i) => i.id)}
        />
      );
    }

    if (row.kind === 'subgroup') {
      return (
        <TimelineSubgroupRow
          sub={row.sub}
          groupKey={row.groupKey}
          count={row.count}
          collapsed={row.collapsed}
          aggregateRect={
            row.aggregateSpan ? spanToRect(row.aggregateSpan.start, row.aggregateSpan.end) : null
          }
          labelW={labelW}
          trackWidth={trackWidth}
          onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.bucket.length)}
          onToggle={() => toggleGroup(row.groupKey)}
        />
      );
    }

    if (row.kind === 'add') {
      return (
        <TimelineQuickAdd
          indented={subgrouped}
          labelW={labelW}
          trackWidth={trackWidth}
          dayLines={dayLines}
          todayInRange={todayInRange}
          todayLeft={todayLeft}
          onAdd={async (title) => {
            await quickCreate({ ...newIssueDefaults, ...groupDefaults(row.assign), title });
          }}
        />
      );
    }

    const { issue, span } = row;
    const active = preview?.issueId === issue.id;
    const rect = spanToRect(active ? preview!.start : span.start, active ? preview!.end : span.end);
    return (
      <TimelineIssueBlock
        issueId={issue.id}
        disabled={!reorder.manualOrder}
        onDrop={(ids) => reorder.moveIssues(ids, row.assign, row.bucket, row.index)}
      >
        <TimelineIssueRow
          project={project}
          issue={issue}
          maps={maps}
          span={span}
          rect={rect}
          color={issueColor(issue, maps)}
          active={active}
          indented={subgrouped}
          labelW={labelW}
          columns={columns}
          trackWidth={trackWidth}
          dayLines={dayLines}
          todayInRange={todayInRange}
          todayLeft={todayLeft}
          readOnly={barsReadOnly}
          selectable={!readOnly}
          onBeginDrag={beginDrag}
          onOpen={onOpenIssue}
        />
        <TimelineSubtaskRows
          project={project}
          issueId={issue.id}
          indented={subgrouped}
          maps={maps}
          labelW={labelW}
          columns={columns}
          readOnly={barsReadOnly}
          trackWidth={trackWidth}
          dayLines={dayLines}
          todayInRange={todayInRange}
          todayLeft={todayLeft}
          spanToRect={spanToRect}
          onOpen={onOpenIssue}
        />
        <TimelineLinkRows
          project={project}
          links={issue.links}
          indented={subgrouped}
          maps={maps}
          labelW={labelW}
          columns={columns}
          readOnly={barsReadOnly}
          trackWidth={trackWidth}
          dayLines={dayLines}
          todayInRange={todayInRange}
          todayLeft={todayLeft}
          spanToRect={spanToRect}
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
        onDragCancel={reorder.onDragCancel}
        onDragEnd={reorder.onDragEnd}
      >
        <div ref={scrollRef} className="h-full overflow-auto">
          <div className="relative" style={{ width: labelW + trackWidth }}>
            <TimelineHeader
              labelW={labelW}
              trackWidth={trackWidth}
              dayW={DAY_W}
              months={months}
              days={days}
              corner={columns.length > 0 && <TimelineColumnHeader columns={columns} />}
            />
            {!narrow && <TimelineLabelResizer labelW={titleW} onResize={setTitleWidth} />}

            <TimelineRows rows={rows} scrollRef={scrollRef} renderRow={renderRow} />
          </div>
        </div>

        <IssueDragOverlay issue={reorder.activeIssue} count={reorder.activeCount} />
      </DndContext>
    </BulkSelection>
  );
}
