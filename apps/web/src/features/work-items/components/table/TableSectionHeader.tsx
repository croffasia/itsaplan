import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import { type IssueGroup } from '@/utils/project';
import { GroupDot } from '../shared/GroupDot';
import { HeaderIconButton } from '../shared/HeaderIconButton';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { TableDropZone } from './TableDropZone';

// A primary group header row. A drop onto it appends to the group's bucket
// (disabled when sub-grouped, where issues live under sub-headers). `selectIds`
// are the group's issues for its select-all toggle, null in a read-only share.
export function TableSectionHeader({
  group,
  count,
  collapsed,
  disabled,
  dropId,
  section,
  onDrop,
  onToggle,
  onAddIssue,
  canAdd,
  selectIds,
}: {
  group: IssueGroup;
  count: number;
  collapsed: boolean;
  disabled: boolean;
  dropId: string;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  onToggle: () => void;
  onAddIssue: () => void;
  canAdd: boolean;
  selectIds: number[] | null;
}) {
  const t = useTranslations('workItems');
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <TableDropZone
      id={dropId}
      section={section}
      disabled={disabled}
      onDrop={onDrop}
      className="group/column flex items-center justify-between bg-group-row px-4 py-1.5"
    >
      <button
        type="button"
        {...triggerProps}
        onClick={onToggle}
        className="flex items-center gap-2 text-sm font-medium text-foreground"
      >
        <Chevron ref={ref} size={14} className="text-subtle-foreground" />
        <GroupDot group={group} />
        {group.name}
        <span className="text-xs font-normal text-subtle-foreground">{count}</span>
      </button>
      <div className="flex items-center gap-1">
        {selectIds && <SelectAllToggle ids={selectIds} />}
        {canAdd && <HeaderIconButton icon={PlusIcon} label={t('newIssue')} onClick={onAddIssue} />}
      </div>
    </TableDropZone>
  );
}
