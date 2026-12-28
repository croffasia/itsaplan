import { useMemo } from 'react';
import { DndContext } from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext } from '@dnd-kit/sortable';
import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { EyeIcon } from '@animateicons/react/lucide/eye-icon';
import { useTranslations } from 'next-intl';
import {
  groupDefaults,
  groupIssues,
  reorderStatusColumns,
  sortIssues,
  statusColumns,
  type WorkItemsViewProps,
  type IssueGroup,
} from '@/utils/project';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { isActiveFilterSet } from '@/utils/filters';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useBoardDnd } from '../../hooks/useBoardDnd';
import { useMaps } from '../../hooks/useMaps';
import { useMoveIssues } from '../../hooks/useMoveIssues';
import { wipStateFor } from '../../utils/wipLimit';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { useStableCallback } from '@/hooks/useStableCallback';
import { usePermissions } from '@/hooks/usePermissions';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { useSelection } from '../../context/useSelection';
import { columnDragId } from '../../utils/dnd';
import { boardCollision, buildColumnGroups, statusColumnId } from '../../utils/kanban';
import { GroupDot } from '../shared/GroupDot';
import { HeaderIconButton } from '../shared/HeaderIconButton';
import { CardOverlay } from './CardOverlay';
import { BoardColumn } from './BoardColumn';
import { CollapsedColumn } from './CollapsedColumn';
import { SortableBoardColumn } from './SortableBoardColumn';
import { WipCount } from './WipCount';

// A column with no issues gets the same empty list on every render.
const NO_ISSUES: BoardIssue[] = [];

// Flat board: one vertically-virtualized column per group, in a horizontal row. A
// trailing "Hidden" panel holds the columns that the user hid.
export default function FlatBoard({
  project,
  filters,
  columnCounts,
  settings,
  onSettingsChange,
  onOpenIssue,
  onAddIssue,
  readOnly,
  scoped,
}: WorkItemsViewProps) {
  const t = useTranslations('workItems');
  const hiddenHeaderHover = useIconHover();
  const groupLabels = useGroupLabels();
  const isPhone = useIsPhone();
  const allStatusColumns = useMemo(() => statusColumns(project).map(([c]) => c), [project]);
  const reorderColumn = useStableCallback((activeId: number, overId: number) => {
    const next = reorderStatusColumns(allStatusColumns, settings.statusOrder, activeId, overId);
    onSettingsChange({ ...settings, statusOrder: next });
  });
  const dnd = useBoardDnd(
    readOnly,
    !readOnly && settings.group === 'status' ? reorderColumn : undefined,
  );
  const moveIssues = useMoveIssues(project, settings.sort, columnCounts, settings.statusOrder);
  const selection = useSelection();
  const { can } = usePermissions();
  const filtered = isActiveFilterSet(filters);

  // Hidden columns are stored in the view's display (settings.hiddenGroups). A
  // toggle writes through onSettingsChange. On a saved view that is a display edit,
  // applied on Save. On the All tab it reaches localStorage at once.
  const hiddenSet = new Set(settings.hiddenGroups);
  const setHidden = (key: string, hide: boolean) =>
    onSettingsChange({
      ...settings,
      hiddenGroups: hide
        ? [...settings.hiddenGroups, key]
        : settings.hiddenGroups.filter((k) => k !== key),
      // A hidden column is off the board, so it cannot stay pinned.
      pinnedGroup: hide && settings.pinnedGroup === key ? null : settings.pinnedGroup,
    });

  // Collapsed columns keep their position as a narrow strip. The state is stored in
  // the view's display (settings.collapsedGroups) and persists the same way as
  // hiddenGroups.
  const collapsedSet = new Set(settings.collapsedGroups);
  const setCollapsed = (key: string, collapse: boolean) =>
    onSettingsChange({
      ...settings,
      collapsedGroups: collapse
        ? [...settings.collapsedGroups, key]
        : settings.collapsedGroups.filter((k) => k !== key),
    });

  // At most one column is pinned. It persists the same way as the two sets above.
  const togglePin = (key: string) =>
    onSettingsChange({ ...settings, pinnedGroup: settings.pinnedGroup === key ? null : key });

  // The board's data is memoized on its inputs, so a render of the page that changes
  // none of them hands the memoized columns and cards the same objects.
  const groups = useMemo(
    () => buildColumnGroups(project, settings.group, groupLabels, filters, settings.statusOrder),
    [project, settings.group, groupLabels, filters, settings.statusOrder],
  );
  const sorted = useMemo(
    () => sortIssues(project.issues, settings.sort, project, settings.statusOrder),
    [project, settings.sort, settings.statusOrder],
  );
  const issuesByGroup = useMemo(
    () => groupIssues(groups, sorted, settings.group),
    [groups, sorted, settings.group],
  );
  const maps = useMaps(project);
  const wipByGroup = useMemo(
    () => new Map(groups.map((g) => [g.key, wipStateFor(g.assign, project.columns, columnCounts)])),
    [groups, project.columns, columnCounts],
  );

  // Empty groups are removed when "Show empty columns" is off. A manual hide moves
  // any of the remaining groups into the "Hidden" panel.
  const baseGroups = settings.showEmptyGroups
    ? groups
    : groups.filter((g) => (issuesByGroup.get(g.key)?.length ?? 0) > 0);
  const visibleGroups = baseGroups.filter((g) => !hiddenSet.has(g.key));
  const hiddenGroups = baseGroups.filter((g) => hiddenSet.has(g.key));

  // The pinned column renders first. A key that names no group on the board
  // (another grouping field, a since-deleted column) pins nothing.
  const pinnedGroup = visibleGroups.find((g) => g.key === settings.pinnedGroup) ?? null;
  const orderedGroups = pinnedGroup
    ? [pinnedGroup, ...visibleGroups.filter((g) => g !== pinnedGroup)]
    : visibleGroups;
  usePublishIssueOrder(
    orderedGroups
      .filter((g) => !collapsedSet.has(g.key))
      .flatMap((g) => (issuesByGroup.get(g.key) ?? []).map((i) => i.id)),
  );

  // A drop between two cards only holds when the view is ordered manually; with any
  // other sort the column alone takes the drop (useMoveIssues).
  const manualOrder = settings.sort.field === 'manual';

  const wipOf = (group: IssueGroup) => wipByGroup.get(group.key) ?? null;

  const moveIssue = useStableCallback((issueIds: number[], group: IssueGroup, index: number) => {
    if (group.assign) {
      moveIssues(issueIds, group.assign, issuesByGroup.get(group.key) ?? [], index);
    }
  });

  const addIssueTo = useStableCallback((group: IssueGroup) =>
    onAddIssue(groupDefaults(group.assign)),
  );
  const hideGroup = useStableCallback((group: IssueGroup) => setHidden(group.key, true));
  const collapseGroup = useStableCallback((group: IssueGroup) => setCollapsed(group.key, true));
  const togglePinGroup = useStableCallback((group: IssueGroup) => togglePin(group.key));

  // Unpinned state columns can be reordered by dragging their headers; the pinned column
  // stays first and collapsed/hidden columns keep their place in statusOrder.
  const sortableGroups =
    !readOnly && !isPhone && settings.group === 'status'
      ? orderedGroups.filter((g) => g !== pinnedGroup && statusColumnId(g) != null)
      : [];
  const canReorderColumns =
    sortableGroups.length > 1 && sortableGroups.some((g) => !collapsedSet.has(g.key));
  const sortableIds = canReorderColumns
    ? sortableGroups.map((g) => columnDragId(statusColumnId(g)!))
    : [];

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={boardCollision}
      onDragStart={dnd.onDragStart}
      onDragEnd={dnd.onDragEnd}
    >
      <SortableContext items={sortableIds} strategy={horizontalListSortingStrategy}>
        <div
          data-board-row=""
          className="flex h-full gap-3 overflow-x-auto p-4"
          onClick={selection.clear}
        >
          {orderedGroups.map((group) => {
            const collapsed = collapsedSet.has(group.key);
            const columnId = statusColumnId(group);
            const node = collapsed ? (
              <CollapsedColumn
                key={group.key}
                group={group}
                count={issuesByGroup.get(group.key)?.length ?? 0}
                wip={wipOf(group)}
                showLimit={!scoped}
                pinned={group === pinnedGroup}
                onExpand={() => setCollapsed(group.key, false)}
                onTogglePin={() => togglePin(group.key)}
                onAddIssue={() => addIssueTo(group)}
                readOnly={readOnly}
              />
            ) : (
              <BoardColumn
                key={group.key}
                project={project}
                group={group}
                issues={issuesByGroup.get(group.key) ?? NO_ISSUES}
                maps={maps}
                properties={settings.properties}
                manualOrder={manualOrder}
                wip={wipOf(group)}
                showLimit={!scoped}
                filtered={filtered}
                columnCounts={columnCounts}
                boardIssues={sorted}
                onMoveIssue={moveIssue}
                onOpenIssue={onOpenIssue}
                onAddIssue={addIssueTo}
                onHide={hideGroup}
                onCollapse={collapseGroup}
                pinned={group === pinnedGroup}
                onTogglePin={togglePinGroup}
                canCreate={can('work_items', 'create')}
                canEdit={can('work_items', 'edit')}
                readOnly={readOnly}
              />
            );
            if (!canReorderColumns || group === pinnedGroup || columnId == null) return node;
            return (
              <SortableBoardColumn
                key={group.key}
                id={columnDragId(columnId)}
                draggable={!collapsed}
              >
                {node}
              </SortableBoardColumn>
            );
          })}

          {hiddenGroups.length > 0 && (
            <div className="ml-auto w-64 shrink-0 self-start rounded-md border p-2">
              <div
                {...hiddenHeaderHover.triggerProps}
                className="flex w-full items-center gap-1.5 px-1 py-1 text-sm font-medium text-muted-foreground"
              >
                <ChevronDownIcon ref={hiddenHeaderHover.ref} size={16} />
                {settings.group === 'status' ? t('hiddenColumns') : t('hiddenGroups')}
              </div>
              <div className="mt-1 flex flex-col gap-1">
                {hiddenGroups.map((group) => (
                  <div
                    key={group.key}
                    className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-accent/40"
                  >
                    <div className="flex items-center gap-2 text-foreground">
                      <GroupDot group={group} />
                      {group.name}
                      <WipCount
                        filteredCount={issuesByGroup.get(group.key)?.length ?? 0}
                        wip={scoped ? null : wipOf(group)}
                        filtered={filtered}
                      />
                    </div>
                    {!readOnly && (
                      <HeaderIconButton
                        icon={EyeIcon}
                        label={t('show')}
                        onClick={() => setHidden(group.key, false)}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SortableContext>

      <CardOverlay
        issues={project.issues}
        maps={maps}
        properties={settings.properties}
        groups={canReorderColumns ? orderedGroups : undefined}
      />
    </DndContext>
  );
}
