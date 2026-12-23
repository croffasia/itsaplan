import { useMemo, useRef } from 'react';
import { DndContext } from '@dnd-kit/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { BoardIssue, Issue } from '@/lib/api/endpoints/issues';
import {
  buildGroups,
  buildMaps,
  mergeAssign,
  nestIssues,
  sortIssues,
  type WorkItemsViewProps,
  type IssueGroup,
} from '@/utils/project';
import { isActiveFilterSet } from '@/utils/filters';
import { cn } from '@/lib/utils';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import { useBoardDnd } from '../../hooks/useBoardDnd';
import { useMoveIssues } from '../../hooks/useMoveIssues';
import { wipStateFor } from '../../utils/wipLimit';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { useSelection } from '../../context/useSelection';
import { GroupDot } from '../shared/GroupDot';
import { WipCount } from './WipCount';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { CardOverlay } from './CardOverlay';
import { SwimlaneCell } from './SwimlaneCell';
import { SwimlaneFoldedCell } from './SwimlaneFoldedCell';
import { SwimlaneHeader } from './SwimlaneHeader';
import { isSubgroupFolded, toggleSubgroup } from '../../utils/subgroupFold';
import { boardCollision, COLUMN_WIDTH, collapsedSwimlanesKey } from '../../utils/kanban';

// One flattened swimlane block: its header, then a row of columns.
interface SwimlaneRow {
  swimlane: IssueGroup;
  count: number;
  // Column groups paired with this swimlane's issues for each column, in
  // column display order.
  cells: { column: IssueGroup; issues: BoardIssue[] }[];
}

// Swimlane board: columns split into horizontal swimlanes. The swimlanes are the
// virtualized unit (only the ones near the viewport are in the DOM); within a
// visible swimlane every card renders, since a swimlane's per-column list is
// short. The whole board scrolls both axes together so the columns stay aligned
// with the sticky column header row.
export default function SwimlaneBoard({
  project,
  filters,
  columnCounts,
  settings,
  onOpenIssue,
  readOnly,
  scoped,
}: WorkItemsViewProps) {
  const groupLabels = useGroupLabels();
  const filtered = isActiveFilterSet(filters);
  const dnd = useBoardDnd(readOnly);
  const moveIssues = useMoveIssues(project, settings.sort, columnCounts);
  const selection = useSelection();
  const collapsed = usePersistedSet(collapsedSwimlanesKey(project.project.id, settings.subgroup));

  // Memoized: every card takes the maps, and a new object renders every card again.
  const maps = useMemo(() => buildMaps(project), [project]);
  const columnGroups = buildGroups(project, settings.group, groupLabels, filters);
  const swimlaneGroups = buildGroups(project, settings.subgroup, groupLabels, filters);
  const sorted = sortIssues(project.issues, settings.sort, project);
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

  // Build one row per swimlane, dropping empty swimlanes when empty groups are
  // hidden.
  const rows: SwimlaneRow[] = [];
  for (const swimlane of swimlaneGroups) {
    const inner = nested.get(swimlane.key)!;
    const count = columns.reduce((n, c) => n + (inner.get(c.key)?.length ?? 0), 0);
    if (!settings.showEmptyGroups && count === 0) continue;
    rows.push({
      swimlane,
      count,
      cells: columns.map((column) => ({ column, issues: inner.get(column.key) ?? [] })),
    });
  }

  const isFolded = (row: SwimlaneRow) =>
    isSubgroupFolded(collapsed.values, row.swimlane.key, row.count);

  // Swimlane by swimlane, each from its first column on.
  usePublishIssueOrder(
    rows
      .filter((row) => !isFolded(row))
      .flatMap((row) => row.cells.flatMap((cell) => cell.issues.map((i) => i.id))),
  );

  // Every visible issue id per column, across swimlanes — the target of a column
  // header's select-all.
  const idsByColumn = new Map<string, number[]>();
  for (const row of rows) {
    for (const cell of row.cells) {
      const list = idsByColumn.get(cell.column.key) ?? [];
      for (const i of cell.issues) list.push(i.id);
      idsByColumn.set(cell.column.key, list);
    }
  }

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (isFolded(rows[index]) ? 32 : 260),
    overscan: 3,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => rows[index].swimlane.key,
  });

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
    const assign = mergeAssign(column.assign, swimlane.assign);
    if (assign) moveIssues(issueIds, assign, cellIssues, index);
  }

  // Inner width so the sticky header and every swimlane share one horizontal
  // scroll; gap-3 (12px) between columns matches the flat board.
  const innerWidth = columns.length * COLUMN_WIDTH + Math.max(0, columns.length - 1) * 12 + 32;

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={boardCollision}
      onDragStart={dnd.onDragStart}
      onDragEnd={dnd.onDragEnd}
    >
      {/* A click on the board background (not a card or control) clears the
          selection, like Escape. */}
      <div
        ref={scrollRef}
        className="h-full overflow-auto"
        onClick={() => selection.isSelecting && selection.clear()}
      >
        <div style={{ width: innerWidth }}>
          {/* Column header row, sticky so it stays put while swimlanes scroll. */}
          <div
            className="sticky top-0 z-10 flex gap-3 border-b border-divider bg-background px-4 py-2"
            onClick={(e) => e.stopPropagation()}
          >
            {columns.map((column) => (
              <div
                key={column.key}
                className="group/column flex items-center gap-2 text-sm font-medium text-foreground"
                style={{ width: COLUMN_WIDTH }}
              >
                <GroupDot group={column} />
                <span className="truncate">{column.name}</span>
                {/* The limit is the whole column's, so it sits here rather than on
                    the swimlane cells, whose counts stay plain. */}
                <WipCount
                  filteredCount={columnTotals.get(column.key) ?? 0}
                  wip={scoped ? null : wipOf(column)}
                  filtered={filtered}
                />
                {!readOnly && (
                  <SelectAllToggle ids={idsByColumn.get(column.key) ?? []} className="ml-auto" />
                )}
              </div>
            ))}
          </div>

          <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const row = rows[vi.index];
              const isCollapsed = isFolded(row);
              return (
                <div
                  key={vi.key}
                  data-index={vi.index}
                  ref={virtualizer.measureElement}
                  className={cn(settings.separateGroups && (vi.index === 0 ? 'pt-2' : 'pt-6'))}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vi.start}px)`,
                  }}
                >
                  <div className="relative">
                    <SwimlaneHeader
                      swimlane={row.swimlane}
                      count={row.count}
                      separate={settings.separateGroups}
                      collapsed={isCollapsed}
                      onToggle={() =>
                        collapsed.update((marks) =>
                          toggleSubgroup(marks, row.swimlane.key, row.count),
                        )
                      }
                    />
                    {isCollapsed && (
                      <div className="pointer-events-none absolute inset-0 flex gap-3 px-4">
                        {row.cells.map(({ column, issues }) => (
                          <SwimlaneFoldedCell
                            key={column.key}
                            cellKey={`${row.swimlane.key}|${column.key}`}
                            onDrop={(issueIds) =>
                              moveIssue(row.swimlane, column, issues, issueIds, issues.length)
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="flex gap-3 px-4 pt-2 pb-4">
                      {row.cells.map(({ column, issues }) => (
                        <SwimlaneCell
                          key={column.key}
                          project={project}
                          issues={issues}
                          maps={maps}
                          properties={settings.properties}
                          cellKey={`${row.swimlane.key}|${column.key}`}
                          manualOrder={manualOrder}
                          readOnly={readOnly}
                          onOpenIssue={onOpenIssue}
                          onMoveIssue={(issueIds, index) =>
                            moveIssue(row.swimlane, column, issues, issueIds, index)
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <CardOverlay issues={project.issues} maps={maps} properties={settings.properties} />
    </DndContext>
  );
}
