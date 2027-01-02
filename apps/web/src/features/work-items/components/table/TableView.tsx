import { useRef } from 'react';
import { DndContext } from '@dnd-kit/core';
import {
  buildGroups,
  groupDefaults,
  sortIssues,
  type GroupAssign,
  type WorkItemsViewProps,
} from '@/utils/project';
import { VirtualRows } from '@/components/common/virtual-rows/VirtualRows';
import { usePermissions } from '@/hooks/usePermissions';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import { useTableColumnWidths } from '../../hooks/useTableColumnWidths';
import { useIssueReorder } from '../../hooks/useIssueReorder';
import { useMaps } from '../../hooks/useMaps';
import { useQuickCreate } from '../../hooks/useQuickCreate';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import {
  buildTableItems,
  COLUMN_HEADER_H,
  collapsedKey,
  columnWidthsKey,
  resolveColumns,
  tableItemKey,
  tablePinnedRow,
  type FlatItem,
} from '../../utils/table';
import { wipAllows, wipStateFor } from '../../utils/wipLimit';
import { isSubgroupFolded, toggleSubgroup } from '../../utils/subgroupFold';
import { AddRowDropZone } from '../shared/AddRowDropZone';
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
  scoped,
  widthScope,
}: TableViewProps) {
  const groupLabels = useGroupLabels();
  const { can } = usePermissions();
  const cellsReadOnly = !!readOnly || !can('work_items', 'edit');
  const reorder = useIssueReorder({
    project,
    sort: settings.sort,
    columnCounts,
    statusOrder: settings.statusOrder,
    readOnly,
  });
  const quickCreate = useQuickCreate(project, onAddIssue);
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
  const separate = subgrouped && settings.separateGroups;
  const sorted = sortIssues(project.issues, settings.sort, project, settings.statusOrder);
  const groups = buildGroups(project, settings.group, groupLabels, filters, settings.statusOrder);
  const subGroups = subgrouped
    ? buildGroups(project, settings.subgroup, groupLabels, filters, settings.statusOrder)
    : [];
  const maps = useMaps(project);

  const { columns, gridTemplate, minWidth, alignTop } = resolveColumns(
    settings.properties,
    customFields,
    widths,
  );

  const items = buildTableItems({
    groups,
    subGroups,
    sorted,
    settings,
    collapsed: collapsed.values,
    canAddTo,
  });
  usePublishIssueOrder(items.flatMap((it) => (it.kind === 'row' ? [it.issue.id] : [])));

  const scrollRef = useRef<HTMLDivElement>(null);

  const columnHeader = (
    <TableColumnHeader
      columns={columns}
      gridTemplate={gridTemplate}
      minWidth={minWidth}
      inBlock={separate}
      onResize={setWidth}
      onResizeEnd={persistWidths}
    />
  );

  // Sorted by a field, a group takes a drop anywhere on it: the sort places the issue.
  const dropSection = (dropKey: string) => (grouped && !reorder.manualOrder ? dropKey : null);
  const append = (item: FlatItem) => (ids: number[]) =>
    reorder.moveIssues(ids, item.assign, item.bucket, item.bucket.length);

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
            section={dropSection(item.dropKey)}
            onDrop={append(item)}
            onToggle={() => collapsed.toggle(item.group.key)}
            selectIds={readOnly ? null : item.bucket.map((i) => i.id)}
            onAddIssue={() => onAddIssue(groupDefaults(item.group.assign))}
            canAdd={item.group.assign != null && canAddTo(item.group.assign)}
          />
        );
      }
      case 'subheader': {
        const isCollapsed = isSubgroupFolded(collapsed.values, item.dropKey, item.count);
        return (
          <div style={{ paddingTop: item.gap }}>
            <TableSubHeader
              sub={item.sub}
              count={item.count}
              separate={separate}
              collapsed={isCollapsed}
              dropId={`sec:${item.dropKey}`}
              section={dropSection(item.dropKey)}
              onDrop={append(item)}
              onToggle={() =>
                collapsed.update((marks) => toggleSubgroup(marks, item.dropKey, item.count))
              }
            />
            {separate && !isCollapsed && item.count > 0 && columnHeader}
          </div>
        );
      }
      case 'row': {
        const section = dropSection(item.dropKey);
        return (
          <TableRow
            project={project}
            issue={item.issue}
            orderedColumns={columns}
            maps={maps}
            showSource={settings.properties.includes('source')}
            showId={settings.properties.includes('id')}
            alignTop={alignTop}
            indented={subgrouped}
            gridTemplate={gridTemplate}
            dropSection={section}
            readOnly={cellsReadOnly}
            selectable={!readOnly}
            onDrop={
              section == null
                ? (ids) => reorder.moveIssues(ids, item.assign, item.bucket, item.index)
                : append(item)
            }
            onOpenIssue={onOpenIssue}
          />
        );
      }
      case 'add':
        return (
          <AddRowDropZone
            dropKey={item.dropKey}
            section={dropSection(item.dropKey)}
            onDrop={append(item)}
          >
            <TableQuickAdd
              indented={subgrouped}
              gridTemplate={gridTemplate}
              defaults={groupDefaults(item.assign)}
              onAdd={async (draft) => {
                await quickCreate({ ...newIssueDefaults, ...groupDefaults(item.assign), ...draft });
              }}
            />
          </AddRowDropZone>
        );
    }
  }

  // An ungrouped table with no issues holds only its add row.
  if (items.every((it) => it.kind === 'add')) {
    return <WorkItemsEmpty filters={filters} readOnly={readOnly} scoped={scoped} />;
  }

  return (
    <BulkSelection project={project} issues={project.issues} readOnly={readOnly}>
      <DndContext
        sensors={reorder.sensors}
        collisionDetection={reorder.collisionDetection}
        onDragStart={reorder.onDragStart}
        onDragEnd={reorder.onDragEnd}
      >
        <div ref={scrollRef} className="h-full overflow-y-auto">
          <div className="relative" style={{ minWidth }}>
            {!separate && columnHeader}
            <VirtualRows
              rows={items}
              rowKey={tableItemKey}
              rowHeight={() => 40}
              pinnedRow={tablePinnedRow}
              pinnedTop={separate ? 0 : COLUMN_HEADER_H}
              scrollRef={scrollRef}
              renderRow={renderItem}
            />
          </div>
        </div>

        <IssueDragOverlay issues={project.issues} />
      </DndContext>
    </BulkSelection>
  );
}
