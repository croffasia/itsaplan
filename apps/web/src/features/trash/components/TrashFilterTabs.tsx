import { useTranslations } from 'next-intl';
import type { TrashKind } from '@/lib/api/endpoints/trash';
import { cn } from '@/lib/utils';

export type TrashFilter = 'all' | TrashKind;

const FILTERS: {
  value: TrashFilter;
  labelKey: 'filterAll' | 'filterIssues' | 'filterComments' | 'filterAttachments';
}[] = [
  { value: 'all', labelKey: 'filterAll' },
  { value: 'issue', labelKey: 'filterIssues' },
  { value: 'comment', labelKey: 'filterComments' },
  { value: 'attachment', labelKey: 'filterAttachments' },
];

export default function TrashFilterTabs({
  value,
  onChange,
}: {
  value: TrashFilter;
  onChange: (next: TrashFilter) => void;
}) {
  const t = useTranslations('trash');
  return (
    <div className="flex flex-wrap items-center gap-1" role="tablist">
      {FILTERS.map((tab) => {
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              active
                ? 'bg-secondary text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {t(tab.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
