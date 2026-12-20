import type { UseQueryResult } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentRevisionSummary } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { cn } from '@/lib/utils';

export default function DocumentHistoryList({
  revisions,
  version,
  selectedId,
  authorNames,
  disabled,
  onSelect,
}: {
  revisions: UseQueryResult<ProjectDocumentRevisionSummary[]>;
  version: number;
  selectedId: number | null;
  authorNames: Record<string, string>;
  disabled: boolean;
  onSelect: (revisionId: number) => void;
}) {
  const t = useTranslations('documents');
  const relativeTime = useRelativeTime();

  if (revisions.isLoading) {
    return (
      <div className="space-y-1.5 p-1" aria-hidden>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (revisions.isError) {
    return (
      <div className="grid min-h-48 place-items-center px-4 text-center">
        <div>
          <p className="text-sm text-muted-foreground">{t('historyLoadFailed')}</p>
          <Button
            type="button"
            className="mt-3"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => void revisions.refetch()}
          >
            <RefreshCw />
            {t('reload')}
          </Button>
        </div>
      </div>
    );
  }
  if (!revisions.data?.length) {
    return (
      <div className="grid min-h-48 place-items-center px-4 text-center text-sm text-muted-foreground">
        {t('noHistory')}
      </div>
    );
  }

  return (
    <ol aria-label={t('versionHistory')} className="flex flex-col gap-0.5">
      {revisions.data.map((revision) => {
        const current = revision.version === version;
        const selected = selectedId === revision.id;
        const author = revision.createdByUserId
          ? (authorNames[revision.createdByUserId] ?? t('unknownAuthor'))
          : t('unknownAuthor');

        return (
          <li key={revision.id}>
            <button
              type="button"
              className={cn(
                'flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-start transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
                selected && 'bg-accent text-accent-foreground hover:bg-accent',
              )}
              aria-current={selected ? 'true' : undefined}
              disabled={disabled}
              onClick={() => onSelect(revision.id)}
            >
              <span className="flex items-center gap-2 text-[13px] font-medium">
                {t('savedVersion', { version: revision.version })}
                {current && (
                  <span className="ms-auto text-xs font-normal text-muted-foreground">
                    {t('currentVersion')}
                  </span>
                )}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {t('versionBy', { name: author, time: relativeTime(revision.createdAt) })}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
