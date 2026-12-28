'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { DocumentComparison } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Over a comparison: which versions it compares, who saved the versions between them, and the
// steps from one changed block to the next.
export default function DocumentChangesToolbar({
  changes,
  count,
  index,
  onNext,
  onPrevious,
  className,
}: {
  changes: DocumentComparison;
  count: number;
  index: number;
  onNext: () => void;
  onPrevious: () => void;
  className?: string;
}) {
  const t = useTranslations('documents.changes');
  const format = useFormatter();
  const names = changes.editors.map((editor) => editor.name);

  return (
    <div
      className={cn(
        'sticky top-0 z-10 flex h-12 items-center gap-3 border-b bg-background px-5 text-[13px]',
        className,
      )}
    >
      <p className="min-w-0 flex-1 truncate text-muted-foreground">
        <span className="font-medium text-foreground">
          {t('range', { from: changes.from.version, to: changes.to.version })}
        </span>
        {names.length > 0 && ` · ${t('editedBy', { names: format.list(names) })}`}
      </p>
      {count > 0 && (
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-xs text-muted-foreground tabular-nums">
            {index < 0 ? t('count', { count }) : t('position', { index: index + 1, count })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('previous')}
            title={t('previous')}
            onClick={onPrevious}
          >
            <ChevronUp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('next')}
            title={t('next')}
            onClick={onNext}
          >
            <ChevronDown />
          </Button>
        </div>
      )}
    </div>
  );
}
