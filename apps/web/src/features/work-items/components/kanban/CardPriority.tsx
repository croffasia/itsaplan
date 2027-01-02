import { useTranslations } from 'next-intl';
import PrioritySelect from '@/components/common/fields/PrioritySelect';
import { PriorityIcon } from '@/components/common/IssueIcons';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { useUpdateIssue } from '@/services/issues.service';
import { CellEditor } from '../shared/CellEditor';

export function CardPriority({ issue, projectRef }: { issue: BoardIssue; projectRef: string }) {
  const t = useTranslations('common.priority');
  const priorityLabel = usePriorityLabel();
  const update = useUpdateIssue(projectRef);
  const value = issue.priority ?? '';
  const label = value ? t('tooltip', { priority: priorityLabel(value) }) : t('none');
  return (
    <CellEditor>
      <PrioritySelect
        value={value}
        onChange={(priority) => {
          if (priority !== value)
            update.mutate({ id: issue.id, patch: { priority: priority || null } });
        }}
        trigger={
          <button
            type="button"
            aria-label={label}
            title={label}
            className="-my-1 -me-1 grid size-6 shrink-0 place-items-center rounded hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PriorityIcon priority={value} />
          </button>
        }
      />
    </CellEditor>
  );
}
