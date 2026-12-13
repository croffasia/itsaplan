import { memo, useCallback, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useIconHover } from '@animateicons/react';
import { ChevronsRightLeftIcon } from '@animateicons/react/lucide/chevrons-right-left-icon';
import { EyeOffIcon } from '@animateicons/react/lucide/eye-off-icon';
import { PinIcon } from '@animateicons/react/lucide/pin-icon';
import { PinOffIcon } from '@animateicons/react/lucide/pin-off-icon';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps, type IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import type { PropertyKey } from '@/utils/viewSettings';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { GroupDot } from '../shared/GroupDot';
import { HeaderIconButton } from '../shared/HeaderIconButton';
import { BoardCard } from './BoardCard';
import { CardDropSlot } from './CardDropSlot';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { useClosedToDrag } from '../../hooks/useClosedToDrag';
import { useNearScreen } from '../../hooks/useNearScreen';
import { BoardColumnDropArea } from './BoardColumnDropArea';
import { BoardColumnZones } from './BoardColumnZones';
import { COLUMN_WIDTH, PINNED_COLUMN, SHOW_ON_COLUMN_HOVER } from '../../utils/kanban';
import { wipAllows, wipFullColor, WIP_FULL_TINT, type WipState } from '../../utils/wipLimit';
import { WipCount } from './WipCount';

// The add button sits under the last card, outside the measured cards. It carries
// its own copy of the gap that CardDropSlot puts above a card (pt-2).
const ADD_BUTTON_GAP = 8;
// The height of an outline button (h-9).
const ADD_BUTTON_HEIGHT = 36;

// One flat-board column: a fixed header plus a vertically scrollable, virtualized
// list of its cards. The DOM holds only the cards in the viewport and near it, so
// a column with a large backlog stays fast. Card heights vary, so the virtualizer
// measures each rendered card instead of assuming a fixed size. A column that is more
// than two columns off screen holds no card at all: a board of many projects has dozens
// of columns in its row, and each would hold a screen of cards otherwise.
// Memoized: the board renders again whenever the page does, as when the issue panel
// opens or closes, and a column whose props did not change is skipped. The column
// calls no dnd-kit hook that follows the drag: the drop target and the project zones
// are components of their own (BoardColumnDropArea, BoardColumnZones), so dragging a
// card over the board renders those and not every column with its cards.
export const BoardColumn = memo(function BoardColumn({
  project,
  group,
  issues,
  maps,
  properties,
  manualOrder,
  onMoveIssue,
  onOpenIssue,
  onAddIssue,
  onHide,
  onCollapse,
  pinned,
  onTogglePin,
  wip,
  showLimit,
  filtered,
  columnCounts,
  boardIssues,
  canCreate,
  canEdit,
  readOnly,
}: {
  project: ProjectDetail;
  group: IssueGroup;
  issues: BoardIssue[];
  maps: Maps;
  properties: PropertyKey[];
  // Whether the view is ordered manually. A card moves within the column only then.
  // With any other sort field, that field decides the order.
  manualOrder: boolean;
  // `index` is where the drop lands in this column's issues. The board turns it
  // into a position for each issue the drag carries.
  onMoveIssue: (issueIds: number[], group: IssueGroup, index: number) => void;
  onOpenIssue: (id: number) => void;
  onAddIssue: (group: IssueGroup) => void;
  onHide: (group: IssueGroup) => void;
  onCollapse: (group: IssueGroup) => void;
  pinned: boolean;
  onTogglePin: (group: IssueGroup) => void;
  // The column's WIP limit. It is null when the column has no limit, and null when
  // the board is not grouped by status or shows several projects. `showLimit` is false
  // on a cycle's or an initiative's board, whose cards are only part of what the limit
  // counts: the header then counts the cards. `filtered` says whether the cards shown
  // are only part of the column.
  wip: WipState | null;
  showLimit: boolean;
  filtered: boolean;
  // Issues per column in the board's projects. A drop is checked against the limit of
  // each card's own project's column.
  columnCounts: Map<number, number>;
  // Every issue that the board holds. It tells which of a drag's cards are already
  // in this column when only some of them are on screen.
  boardIssues: BoardIssue[];
  // Passed in rather than read with usePermissions: that reads the Shell context,
  // which changes on every Shell render, and the column would render with it.
  canCreate: boolean;
  canEdit: boolean;
  readOnly?: boolean;
}) {
  const t = useTranslations('workItems');
  const canCreateIssue = canCreate && !readOnly && group.assign != null && wipAllows(wip, 1);
  const addHover = useIconHover();
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const nearScreen = useNearScreen(columnRef, COLUMN_WIDTH * 2);
  // A column with a full hard limit accepts no card from another column. It is not
  // a drop target during such a drag. Cards already in the column still reorder
  // within it, because that adds no card to the column.
  const closed = useClosedToDrag(project, group, boardIssues, columnCounts);
  const setScrollElement = useCallback((element: HTMLDivElement | null) => {
    scrollRef.current = element;
  }, []);
  const append = (ids: number[]) => onMoveIssue(ids, group, issues.length);
  // The own zone of a split column covers the column's cards, so a card dropped back on it
  // keeps its place instead of going to the end.
  const dropOnOwnZone = (ids: number[]) => {
    if (!ids.every((id) => issues.some((issue) => issue.id === id))) append(ids);
  };

  const virtualizer = useVirtualizer({
    count: issues.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 130,
    overscan: 8,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => issues[index].id,
  });
  const cardsHeight = virtualizer.getTotalSize();

  return (
    <div
      ref={columnRef}
      className={cn(
        'group/column flex h-full shrink-0 flex-col rounded-md bg-kanban-column p-2',
        pinned && PINNED_COLUMN,
        showLimit && wip?.full && WIP_FULL_TINT[wipFullColor(wip)],
      )}
      style={{ width: COLUMN_WIDTH }}
    >
      <div
        className="mb-2 flex items-center justify-between ps-1"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <GroupDot group={group} />
          {group.name}
          <WipCount
            filteredCount={issues.length}
            wip={showLimit ? wip : null}
            filtered={filtered}
          />
        </div>
        <div className="flex items-center gap-1">
          {!readOnly && (
            <>
              <SelectAllToggle ids={issues.map((i) => i.id)} />
              <HeaderIconButton
                icon={pinned ? PinOffIcon : PinIcon}
                label={pinned ? t('unpin') : t('pin')}
                onClick={() => onTogglePin(group)}
                // A pinned column keeps its unpin icon in view, so the pin reads at a glance.
                className={cn('hidden md:inline-flex', !pinned && SHOW_ON_COLUMN_HOVER)}
              />
              <HeaderIconButton
                icon={ChevronsRightLeftIcon}
                label={t('collapse')}
                onClick={() => onCollapse(group)}
                className={SHOW_ON_COLUMN_HOVER}
              />
              <HeaderIconButton
                icon={EyeOffIcon}
                label={t('hide')}
                onClick={() => onHide(group)}
                className={SHOW_ON_COLUMN_HOVER}
              />
            </>
          )}
          {canCreateIssue && (
            <HeaderIconButton
              icon={PlusIcon}
              label={t('newIssue')}
              onClick={() => onAddIssue(group)}
            />
          )}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <BoardColumnDropArea
          id={`col:${group.key}`}
          disabled={closed}
          issues={issues}
          onDrop={append}
          onScrollElement={setScrollElement}
          height={cardsHeight + (canCreateIssue ? ADD_BUTTON_GAP + ADD_BUTTON_HEIGHT : 0)}
          endLineTop={manualOrder && issues.length > 0 ? cardsHeight + 3 : null}
        >
          {(nearScreen ? virtualizer.getVirtualItems() : []).map((vi) => {
            const issue = issues[vi.index];
            return (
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
                <CardDropSlot
                  issueId={issue.id}
                  disabled={!manualOrder || closed}
                  onDrop={(ids) => onMoveIssue(ids, group, vi.index)}
                >
                  <BoardCard
                    project={project}
                    issue={issue}
                    maps={maps}
                    properties={properties}
                    onOpen={onOpenIssue}
                    canEdit={canEdit}
                    readOnly={readOnly}
                  />
                </CardDropSlot>
              </div>
            );
          })}
          {canCreateIssue && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  className="invisible absolute left-0 w-full text-muted-foreground opacity-0 group-focus-within/column:visible group-focus-within/column:opacity-100 group-hover/column:visible group-hover/column:opacity-100"
                  style={{ top: cardsHeight + ADD_BUTTON_GAP }}
                  {...addHover.triggerProps}
                  onClick={() => onAddIssue(group)}
                  aria-label={t('newIssue')}
                >
                  <PlusIcon ref={addHover.ref} size={16} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('newIssue')}</TooltipContent>
            </Tooltip>
          )}
        </BoardColumnDropArea>
        {project.merged && (
          <BoardColumnZones
            project={project}
            group={group}
            shown={nearScreen}
            boardIssues={boardIssues}
            columnCounts={columnCounts}
            onDropOwn={dropOnOwnZone}
          />
        )}
      </div>
    </div>
  );
});
