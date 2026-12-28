import { useMemo, useRef } from 'react';
import { DndContext } from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext } from '@dnd-kit/sortable';
import type { BoardIssue, Issue } from '@/lib/api/endpoints/issues';
import {
  buildGroups,
  groupIssues,
  mergeAssign,
  nestIssues,
  reorderStatusColumns,
  sortIssues,
  statusColumns,
  type WorkItemsViewProps,
  type IssueGroup,
} from '@/utils/project';
import { isActiveFilterSet } from '@/utils/filters';
import { VirtualRows } from '@/components/common/virtual-rows/VirtualRows';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import { useStableCallback } from '@/hooks/useStableCallback';
import { useBoardDnd } from '../../hooks/useBoardDnd';
import { useMaps } from '../../hooks/useMaps';
import { useMoveIssues } from '../../hooks/useMoveIssues';
import { wipStateFor } from '../../utils/wipLimit';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { useSelection } from '../../context/useSelection';
import { CardOverlay } from './CardOverlay';
import { SwimlaneCell } from './SwimlaneCell';
import { SwimlaneColumnHeader } from './SwimlaneColumnHeader';
import { SwimlaneHeader } from './SwimlaneHeader';
import { SwimlaneHeaderCell } from './SwimlaneHeaderCell';
import { isSubgroupFolded, toggleSubgroup } from '../../utils/subgroupFold';
import { columnDragId } from '../../utils/dnd';
import {
  buildColumnGroups,
  COLUMN_WIDTH,
  collapsedSwimlanesKey,
  statusColumnId,
  swimlaneCollision,
} from '../../utils/kanban';

// The pinned swimlane header stays right under the column headers.
const COLUMN_HEADER_H = 41;

interface Swimlane {
  swimlane: IssueGroup;
  count: number;
  // Column groups paired with this swimlane's issues for each column, in
  // column display order.
  cells: { column: IssueGroup; issues: BoardIssue[] }[];
}

// The swimlanes flattened for the virtualizer: a header, then its row of columns unless folded.
// `gap` is the empty room above the header, 0 unless the swimlanes stand apart.
type SwimlaneRow =
  { kind: 'header'; lane: Swimlane; gap: number } | { kind: 'cells'; lane: Swimlane };

const rowKey = (row: SwimlaneRow) => `${row.kind}|${row.lane.swimlane.key}`;
const rowHeight = (row: SwimlaneRow) => (row.kind === 'header' ? 32 + row.gap : 228);
const pinnedRow = (row: SwimlaneRow) =>
  row.kind === 'header' ? { level: 0 as const, gap: row.gap } : null;

// Swimlane board: columns split into horizontal swimlanes. Only the swimlanes near
// the viewport are in the DOM; within a visible swimlane every card renders, since
// a swimlane's per-column list is short. The whole board scrolls both axes together
// so the columns stay aligned with the sticky column header row, and the header of
// the swimlane in view stays under that row.
export default function SwimlaneBoard({
  project,
  filters,
  columnCounts,
  settings,
  onSettingsChange,
  onOpenIssue,
  readOnly,
  scoped,
}: WorkItemsViewProps) {
  const groupLabels = useGroupLabels();
  const filtered = isActiveFilterSet(filters);
  const isPhone = useIsPhone();
  const { can } = usePermissions();
  const canDragColumns = !readOnly && can('work_items', 'edit') && settings.group === 'status';
  const allStatusColumns = useMemo(() => statusColumns(project).map(([c]) => c), [project]);
  const reorderColumn = useStableCallback((activeId: number, overId: number) => {
    const next = reorderStatusColumns(allStatusColumns, settings.statusOrder, activeId, overId);
    onSettingsChange({ ...settings, statusOrder: next });
  });
  const dnd = useBoardDnd(readOnly, canDragColumns ? reorderColumn : undefined);
  const moveIssues = useMoveIssues(project, settings.sort, columnCounts, settings.statusOrder);
  const selection = useSelection();
  const collapsed = usePersistedSet(collapsedSwimlanesKey(project.project.id, settings.subgroup));

  const maps = useMaps(project);
  const columnGroups = buildColumnGroups(
    project,
    settings.group,
    groupLabels,
    filters,
    settings.statusOrder,
  );
  const swimlaneGroups = buildGroups(
    project,
    settings.subgroup,
    groupLabels,
    filters,
    settings.statusOrder,
  );
  const sorted = sortIssues(project.issues, settings.sort, project, settings.statusOrder);
  const nested = nestIssues(
    swimlaneGroups,
    columnGroups,
    sorted,
    settings.subgroup,
    settings.group,
  );

  // A column is shown unless it is empty across every swimlane and empty columns
  // are hidden; its header count is the project-wide total for that column.
  const columnTotals = new Map(
    columnGroups.map((c) => [
      c.key,
      swimlaneGroups.reduce((n, s) => n + (nested.get(s.key)?.get(c.key)?.length ?? 0), 0),
    ]),
  );
  const columns = settings.showEmptyGroups
    ? columnGroups
    : columnGroups.filter((c) => (columnTotals.get(c.key) ?? 0) > 0);

  // Empty swimlanes are dropped when empty groups are hidden.
  const lanes: Swimlane[] = [];
  for (const swimlane of swimlaneGroups) {
    const inner = nested.get(swimlane.key)!;
    const count = columns.reduce((n, c) => n + (inner.get(c.key)?.length ?? 0), 0);
    if (!settings.showEmptyGroups && count === 0) continue;
    lanes.push({
      swimlane,
      count,
      cells: columns.map((column) => ({ column, issues: inner.get(column.key) ?? [] })),
    });
  }

  const isFolded = (lane: Swimlane) =>
    isSubgroupFolded(collapsed.values, lane.swimlane.key, lane.count);

  const rows = lanes.flatMap((lane, index): SwimlaneRow[] => {
    const blockGap = index === 0 ? 8 : 24;
    const gap = settings.separateGroups ? blockGap : 0;
    const header: SwimlaneRow = { kind: 'header', lane, gap };
    return isFolded(lane) ? [header] : [header, { kind: 'cells', lane }];
  });

  // Swimlane by swimlane, each from its first column on.
  usePublishIssueOrder(
    lanes
      .filter((lane) => !isFolded(lane))
      .flatMap((lane) => lane.cells.flatMap((cell) => cell.issues.map((i) => i.id))),
  );

  // Every visible issue id per column, across swimlanes — the target of a column
  // header's select-all.
  const idsByColumn = new Map<string, number[]>();
  for (const lane of lanes) {
    for (const cell of lane.cells) {
      const list = idsByColumn.get(cell.column.key) ?? [];
      for (const i of cell.issues) list.push(i.id);
      idsByColumn.set(cell.column.key, list);
    }
  }

  const scrollRef = useRef<HTMLDivElement>(null);

  // A drop between two cards only holds when the view is ordered manually; with any
  // other sort the cell alone takes the drop (useMoveIssues).
  const manualOrder = settings.sort.field === 'manual';

  const wipOf = (column: IssueGroup) => wipStateFor(column.assign, project.columns, columnCounts);

  function moveIssue(
    swimlane: IssueGroup,
    column: IssueGroup,
    cellIssues: Issue[],
    issueIds: number[],
    index: number,
  ) {
    const inColumns = groupIssues(columnGroups, sorted, settings.group);
    const inSwimlanes = groupIssues(swimlaneGroups, sorted, settings.subgroup);
    const assign = mergeAssign(
      { assign: column.assign, issues: inColumns.get(column.key) ?? [] },
      { assign: swimlane.assign, issues: inSwimlanes.get(swimlane.key) ?? [] },
    );
    moveIssues(issueIds, assign, cellIssues, index);
  }

  function renderRow(row: SwimlaneRow) {
    const { swimlane, count, cells } = row.lane;
    if (row.kind === 'cells') {
      return (
        <div className="flex gap-3 px-4 pt-2 pb-4">
          {cells.map(({ column, issues }) => (
            <SwimlaneCell
              key={column.key}
              project={project}
              issues={issues}
              maps={maps}
              properties={settings.properties}
              cellKey={`${swimlane.key}|${column.key}`}
              manualOrder={manualOrder}
              readOnly={readOnly}
              onOpenIssue={onOpenIssue}
              onMoveIssue={(issueIds, index) =>
                moveIssue(swimlane, column, issues, issueIds, index)
              }
            />
          ))}
        </div>
      );
    }
    return (
      <div style={{ paddingTop: row.gap }}>
        <div className="relative">
          <SwimlaneHeader
            swimlane={swimlane}
            count={count}
            separate={settings.separateGroups}
            collapsed={isFolded(row.lane)}
            onToggle={() => collapsed.update((marks) => toggleSubgroup(marks, swimlane.key, count))}
          />
          <div className="pointer-events-none absolute inset-0 flex gap-3 px-4">
            {cells.map(({ column, issues }) => (
              <SwimlaneHeaderCell
                key={column.key}
                cellKey={`${swimlane.key}|${column.key}`}
                onDrop={(issueIds) => moveIssue(swimlane, column, issues, issueIds, issues.length)}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Inner width so the sticky header and every swimlane share one horizontal
  // scroll; gap-3 (12px) between columns matches the flat board.
  const innerWidth = columns.length * COLUMN_WIDTH + Math.max(0, columns.length - 1) * 12 + 32;
  const canReorderColumns = canDragColumns && !isPhone && columns.length > 1;
  const sortableIds = canReorderColumns
    ? columns.flatMap((c) => {
        const id = statusColumnId(c);
        return id != null ? [columnDragId(id)] : [];
      })
    : [];

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={swimlaneCollision}
      onDragStart={dnd.onDragStart}
      onDragEnd={dnd.onDragEnd}
    >
      {/* A click on the board background (not a card or control) clears the
          selection, like Escape. */}
      <div
        ref={scrollRef}
        data-board-area=""
        className="h-full overflow-auto"
        onClick={selection.clear}
      >
        <div className="relative" style={{ width: innerWidth }}>
          {/* Column header row, sticky so it stays put while swimlanes scroll. */}
          <SortableContext items={sortableIds} strategy={horizontalListSortingStrategy}>
            <div
              data-pinned-row=""
              className="sticky top-0 z-10 flex gap-3 border-b border-divider bg-background px-4"
              style={{ height: COLUMN_HEADER_H }}
              onClick={(e) => e.stopPropagation()}
            >
              {columns.map((column) => (
                <SwimlaneColumnHeader
                  key={column.key}
                  column={column}
                  total={columnTotals.get(column.key) ?? 0}
                  wip={scoped ? null : wipOf(column)}
                  filtered={filtered}
                  issueIds={idsByColumn.get(column.key) ?? []}
                  readOnly={readOnly}
                  sortable={canReorderColumns}
                />
              ))}
            </div>
          </SortableContext>

          <VirtualRows
            rows={rows}
            rowKey={rowKey}
            rowHeight={rowHeight}
            overscan={6}
            pinnedRow={pinnedRow}
            pinnedTop={COLUMN_HEADER_H}
            scrollRef={scrollRef}
            renderRow={renderRow}
          />
        </div>
      </div>

      <CardOverlay
        issues={project.issues}
        maps={maps}
        properties={settings.properties}
        groups={canReorderColumns ? columns : undefined}
      />
    </DndContext>
  );
}
