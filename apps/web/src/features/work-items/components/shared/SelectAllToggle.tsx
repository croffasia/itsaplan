import { ListChecksIcon } from '@animateicons/react/lucide/list-checks-icon';
import { ListXIcon } from '@animateicons/react/lucide/list-x-icon';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useSelection } from '../../context/useSelection';
import { SHOW_ON_COLUMN_HOVER } from '../../utils/kanban';
import { HeaderIconButton } from './HeaderIconButton';

// Group-header toggle that selects or clears every selectable issue in a column or
// section. Renders nothing for a group without one. Hidden until the group header is
// hovered or focused, or a selection is active, and always shown on touch screens —
// needs a `group/column` ancestor for the reveal.
export function SelectAllToggle({ ids, className }: { ids: number[]; className?: string }) {
  const t = useTranslations('workItems');
  const selection = useSelection();
  const selectable = ids.filter(selection.isSelectable);
  if (selectable.length === 0) return null;
  const allSelected = selectable.every(selection.isSelected);
  return (
    <HeaderIconButton
      icon={allSelected ? ListXIcon : ListChecksIcon}
      label={allSelected ? t('deselectAll') : t('selectAll')}
      onClick={() => (allSelected ? selection.remove(selectable) : selection.add(selectable))}
      className={cn(
        allSelected && 'text-primary',
        !selection.isSelecting && !allSelected && SHOW_ON_COLUMN_HOVER,
        className,
      )}
    />
  );
}
