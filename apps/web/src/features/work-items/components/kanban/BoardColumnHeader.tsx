import { memo } from 'react';
import { ChevronsRightLeftIcon } from '@animateicons/react/lucide/chevrons-right-left-icon';
import { EyeOffIcon } from '@animateicons/react/lucide/eye-off-icon';
import { PinIcon } from '@animateicons/react/lucide/pin-icon';
import { PinOffIcon } from '@animateicons/react/lucide/pin-off-icon';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { useColumnDrag } from '../../context/useColumnDrag';
import { DRAGGABLE_FOCUS } from '../../utils/dnd';
import { GroupDot } from '../shared/GroupDot';
import { HeaderIconButton } from '../shared/HeaderIconButton';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { SHOW_ON_COLUMN_HOVER } from '../../utils/kanban';
import type { WipState } from '../../utils/wipLimit';
import { WipCount } from './WipCount';

// The fixed header of a flat-board column: its name, its count and its actions.
// Memoized because a column renders again on every scroll step.
export const BoardColumnHeader = memo(function BoardColumnHeader({
  group,
  issues,
  wip,
  filtered,
  pinned,
  canCreateIssue,
  readOnly,
  onTogglePin,
  onCollapse,
  onHide,
  onAddIssue,
}: {
  group: IssueGroup;
  issues: BoardIssue[];
  // Null where the header counts the cards instead of the limit.
  wip: WipState | null;
  filtered: boolean;
  pinned: boolean;
  canCreateIssue: boolean;
  readOnly?: boolean;
  onTogglePin: (group: IssueGroup) => void;
  onCollapse: (group: IssueGroup) => void;
  onHide: (group: IssueGroup) => void;
  onAddIssue: (group: IssueGroup) => void;
}) {
  const t = useTranslations('workItems');
  const drag = useColumnDrag();
  return (
    <div
      className="mb-2 flex items-center justify-between gap-1 ps-1"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={drag?.setActivatorNodeRef}
        {...drag?.attributes}
        {...drag?.listeners}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-foreground',
          drag && 'cursor-grab rounded-sm select-none active:cursor-grabbing',
          drag && DRAGGABLE_FOCUS,
        )}
      >
        <GroupDot group={group} />
        <span className="truncate">{group.name}</span>
        <WipCount filteredCount={issues.length} wip={wip} filtered={filtered} />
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
  );
});
