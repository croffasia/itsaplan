import { memo } from 'react';
import { ChevronsRightLeftIcon } from '@animateicons/react/lucide/chevrons-right-left-icon';
import { useTranslations } from 'next-intl';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { DateField } from '@/utils/viewSettings';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import ToolbarIconButton from '@/components/layout/ToolbarIconButton';
import { dateFieldWording } from '../../utils/calendar';
import { SelectAllToggle } from '../shared/SelectAllToggle';

// The header of the unscheduled panel. Memoized because the panel renders again on every
// scroll step.
export const CalendarUnscheduledHeader = memo(function CalendarUnscheduledHeader({
  dateField,
  issues,
  onCollapse,
  selectable,
}: {
  dateField: DateField;
  issues: Issue[];
  onCollapse?: () => void;
  selectable: boolean;
}) {
  const t = useTranslations('workItems');
  return (
    <div className="group/column mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground">
      {t(`calendar.noDate.${dateFieldWording(dateField)}`)}
      <span className="text-xs font-normal text-subtle-foreground">{issues.length}</span>
      <div className="ms-auto flex items-center gap-1">
        {selectable && <SelectAllToggle ids={issues.map((i) => i.id)} />}
        {onCollapse && (
          <Tooltip>
            <TooltipTrigger asChild>
              <ToolbarIconButton
                icon={ChevronsRightLeftIcon}
                className="p-1"
                onClick={onCollapse}
                aria-label={t('collapse')}
              />
            </TooltipTrigger>
            <TooltipContent>{t('collapse')}</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
});
