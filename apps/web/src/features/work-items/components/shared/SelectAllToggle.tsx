import { ListChecksIcon } from '@animateicons/react/lucide/list-checks-icon';
import { ListXIcon } from '@animateicons/react/lucide/list-x-icon';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useSelected, useSelection } from '../../context/useSelection';
import { SHOW_ON_COLUMN_HOVER } from '../../utils/kanban';
import { HeaderIconButton } from './HeaderIconButton';

// Group-header toggle that selects or clears every issue id in a column or section.
// Renders nothing for an empty group. Hidden until the group header is hovered or
// focused, or a selection is active, and always shown on touch screens — needs a
// `group/column` ancestor for the reveal.
export function SelectAllToggle({ ids, className }: { ids: number[]; className?: string }) {
  const t = useTranslations('workItems');
  const selection = useSelection();
  const allSelected = useSelected((selected) => ids.every((id) => selected.has(id)));
  const selecting = useSelected((selected) => selected.size > 0);
  if (ids.length === 0) return null;
  return (
    <HeaderIconButton
      icon={allSelected ? ListXIcon : ListChecksIcon}
      label={allSelected ? t('deselectAll') : t('selectAll')}
      onClick={() => (allSelected ? selection.remove(ids) : selection.add(ids))}
      className={cn(
        allSelected && 'text-primary',
        !selecting && !allSelected && SHOW_ON_COLUMN_HOVER,
        className,
      )}
    />
  );
}
