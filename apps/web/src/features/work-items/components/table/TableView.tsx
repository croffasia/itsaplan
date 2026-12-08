import { useRef } from 'react';
import { DndContext } from '@dnd-kit/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  buildGroups,
  buildMaps,
  groupDefaults,
  sortIssues,
  type GroupAssign,
  type WorkItemsViewProps,
} from '@/utils/project';
import { usePermissions } from '@/hooks/usePermissions';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import { useTableColumnWidths } from '../../hooks/useTableColumnWidths';
import { useIssueReorder } from '../../hooks/useIssueReorder';
import { useQuickCreate } from '../../hooks/useQuickCreate';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import {
  buildTableItems,
  collapsedKey,
  columnWidthsKey,
  resolveColumns,
  resolveCompactColumns,
  type FlatItem,
} from '../../utils/table';
import { wipAllows, wipStateFor } from '../../utils/wipLimit';
import { BulkSelection } from '../shared/BulkSelection';
import { IssueDragOverlay } from '../shared/IssueDragOverlay';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import { TableColumnHeader } from './TableColumnHeader';
import { TableSectionHeader } from './TableSectionHeader';
import { TableSubHeader } from './TableSubHeader';
import { TableRow } from './TableRow';
import { TableQuickAdd } from './TableQuickAdd';

interface TableViewProps extends WorkItemsViewProps {
  // Which stored set of column widths this table uses: a saved view's own, the
  // All tab's, or the single set every cycle / initiative board shares.
  widthScope: string;
  // A list without a column header: priority as an icon before the title, the other
  // values at the end of the row.
  compact?: boolean;
}

export default function TableView({
  project,
  filters,
  customFields,
  settings,
  onOpenIssue,
  onAddIssue,
  newIssueDefaults,
  columnCounts,
  readOnly,
  widthScope,
  compact = false,
}: TableViewProps) {
  const groupLabels = useGroupLabels();
  const { can } = usePermissions();
  const cellsReadOnly = !!readOnly || !can('work_items', 'edit');
  const reorder = useIssueReorder({ project, sort: settings.sort, columnCounts, readOnly });
  const quickCreate = useQuickCreate(project);
  const canCreate = !readOnly && can('work_items', 'create');
  const canAddTo = (assign: GroupAssign | null) =>
    canCreate && wipAllows(wipStateFor(assign, project.columns, columnCounts), 1);
  const collapsed = usePersistedSet(
    collapsedKey(project.project.id, settings.group, settings.subgroup),
  );
  const { widths, setWidth, persistWidths } = useTableColumnWidths(
    columnWidthsKey(project.project.key, widthScope),
  );

  const grouped = settings.group !== 'none';
  const subgrouped = grouped && settings.subgroup !== 'none';
  const sorted = sortIssues(project.issues, settings.sort, project);
  const groups = buildGroups(project, settings.group, groupLabels, filters);
  const subGroups = subgrouped ? buildGroups(project, settings.subgroup, groupLabels, filters) : [];
  const maps = buildMaps(project);

  const { columns, gridTemplate, minWidth, alignTop } = compact
    ? resolveCompactColumns(settings.properties, customFields)
    : resolveColumns(settings.properties, customFields, widths);

  const items = buildTableItems({
    groups,
    subGroups,
    sorted,
    settings,
    collapsed: collapsed.values,
    canAddTo,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 12,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => {
      const it = items[index];
      if (it.kind === 'header') return `h${it.group.key}`;
      if (it.kind === 'subheader') return `s${it.dropKey}`;
      if (it.kind === 'add') return `a${it.dropKey}`;
      return `r${it.issue.id}`;
    },
  });

  function renderItem(item: FlatItem) {
    switch (item.kind) {
      case 'header': {
        // When sub-grouped, issues live under the sub-headers, so the group header
        // is only a drop target while the group is collapsed and they are hidden.
        const isCollapsed = collapsed.values.has(item.group.key);
        return (
          <TableSectionHeader
            group={item.group}
            count={item.count}
            collapsed={isCollapsed}
            disabled={subgrouped && !isCollapsed}
            dropId={`sec:${item.dropKey}`}
            onDrop={(ids) => reorder.moveIssues(ids, item.assign, item.bucket, item.bucket.length)}
            onToggle={() => collapsed.toggle(item.group.key)}
            selectIds={readOnly ? null : item.bucket.map((i) => i.id)}
            onAddIssue={() => onAddIssue(groupDefaults(item.group.assign))}
            canAdd={item.group.assign != null && canAddTo(item.group.assign)}
          />
        );
      }
      case 'subheader':
        return (
          <TableSubHeader
            sub={item.sub}
            count={item.count}
            collapsed={collapsed.values.has(item.dropKey)}
            dropId={`sec:${item.dropKey}`}
            onDrop={(ids) => reorder.moveIssues(ids, item.assign, item.bucket, item.bucket.length)}
            onToggle={() => collapsed.toggle(item.dropKey)}
          />
        );
      case 'row':
        return (
          <TableRow
            project={project}
            issue={item.issue}
            orderedColumns={columns}
            maps={maps}
            showSource={settings.properties.includes('source')}
            showId={settings.properties.includes('id')}
            priorityIcon={compact && settings.properties.includes('priority')}
            compact={compact}
            alignTop={alignTop}
            indented={subgrouped}
            gridTemplate={gridTemplate}
            dropDisabled={!reorder.manualOrder && grouped}
            readOnly={cellsReadOnly}
            selectable={!readOnly}
            onDrop={(ids) => reorder.moveIssues(ids, item.assign, item.bucket, item.index)}
            onOpenIssue={onOpenIssue}
          />
        );
      case 'add':
        return (
          <TableQuickAdd
            indented={subgrouped}
            gridTemplate={gridTemplate}
            onAdd={async (title) => {
              await quickCreate({ ...newIssueDefaults, ...groupDefaults(item.assign), title });
            }}
          />
        );
    }
  }

  // An ungrouped table with no issues holds only its add row.
  if (items.every((it) => it.kind === 'add')) return <WorkItemsEmpty filters={filters} />;

  return (
    <BulkSelection project={project} issues={project.issues} readOnly={readOnly}>
      <DndContext
        sensors={reorder.sensors}
        collisionDetection={reorder.collisionDetection}
        onDragStart={reorder.onDragStart}
        onDragCancel={reorder.onDragCancel}
        onDragEnd={reorder.onDragEnd}
      >
        <div ref={scrollRef} className="h-full overflow-y-auto">
          {!compact && (
            <TableColumnHeader
              columns={columns}
              gridTemplate={gridTemplate}
              minWidth={minWidth}
              onResize={setWidth}
              onResizeEnd={persistWidths}
            />
          )}

          <div
            style={{
              height: virtualizer.getTotalSize(),
              position: 'relative',
              width: '100%',
              minWidth,
            }}
          >
            {virtualizer.getVirtualItems().map((vi) => (
              <div
                key={vi.key}
                data-index={vi.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${vi.start}px)`,
                }}
              >
                {renderItem(items[vi.index])}
              </div>
            ))}
          </div>
        </div>

        <IssueDragOverlay issue={reorder.activeIssue} count={reorder.activeCount} />
      </DndContext>
    </BulkSelection>
  );
}
