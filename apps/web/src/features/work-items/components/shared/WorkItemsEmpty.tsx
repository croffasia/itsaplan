import { useTranslations } from 'next-intl';
import { isActiveFilterSet } from '@/utils/filters';
import type { WorkItemsViewProps } from '@/utils/project';
import { EmptyState } from '@/components/common/page/EmptyState';

export function WorkItemsEmpty({
  filters,
  readOnly,
  scoped,
}: Pick<WorkItemsViewProps, 'filters' | 'readOnly' | 'scoped'>) {
  const t = useTranslations('workItems.empty');
  const filtered = isActiveFilterSet(filters);
  return (
    <div className="flex h-full flex-col">
      <EmptyState
        title={filtered ? t('filteredTitle') : t('title')}
        description={filtered ? t('filteredDescription') : t('description')}
        docs={filtered || readOnly || scoped ? undefined : 'work-items'}
      />
    </div>
  );
}
