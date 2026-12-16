import type { UseQueryResult } from '@tanstack/react-query';
import { Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import type { ProjectDocumentRevision } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import DocumentCover from '../DocumentCover';
import DocumentMarkdownEditor from '../DocumentMarkdownEditor';

const noop = () => undefined;

export default function DocumentHistoryPreview({
  revision,
  version,
  authorNames,
  canRestore,
  restoringRevisionId,
  restoreFailed,
  disabled,
  onRestore,
}: {
  revision: UseQueryResult<ProjectDocumentRevision>;
  version: number;
  authorNames: Record<string, string>;
  canRestore: boolean;
  restoringRevisionId: number | null;
  restoreFailed: boolean;
  disabled: boolean;
  onRestore: (revisionId: number) => void;
}) {
  const t = useTranslations('documents');
  const relativeTime = useRelativeTime();

  if (revision.isLoading) {
    return (
      <div className="space-y-3 p-6" aria-hidden>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );
  }
  if (revision.isError) {
    return (
      <div className="grid min-h-72 place-items-center px-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground">{t('historyLoadFailed')}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3"
            disabled={disabled}
            onClick={() => void revision.refetch()}
          >
            <RefreshCw />
            {t('reload')}
          </Button>
        </div>
      </div>
    );
  }
  const selected = revision.data;
  if (!selected) {
    return (
      <div className="grid min-h-72 place-items-center px-6 text-sm text-muted-foreground">
        {t('selectVersion')}
      </div>
    );
  }

  const current = selected.version === version;
  const author = selected.createdByUserId
    ? (authorNames[selected.createdByUserId] ?? t('unknownAuthor'))
    : t('unknownAuthor');

  return (
    <>
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-4 bg-background px-8">
        <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
          {t('savedVersion', { version: selected.version })}
          <span className="truncate font-normal text-muted-foreground">
            {current
              ? t('currentVersion')
              : t('versionBy', { name: author, time: relativeTime(selected.createdAt) })}
          </span>
        </p>
        {canRestore && !current && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onRestore(selected.id)}
          >
            {restoringRevisionId === selected.id ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RotateCcw />
            )}
            {t('restoreVersion')}
          </Button>
        )}
      </header>
      <article className="max-w-3xl px-8 pt-2 pb-8">
        {restoreFailed && (
          <p
            className="mb-5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {t('saveFailed')}
          </p>
        )}
        {selected.cover && (
          <DocumentCover
            cover={selected.cover}
            position={selected.coverPosition}
            className="mb-6 h-28 rounded-lg"
          />
        )}
        <DocumentMarkdownEditor
          key={selected.id}
          defaultValue={selected.content}
          defaultJson={selected.contentJson}
          editable={false}
          placeholder=""
          className="text-sm leading-6"
          onReady={noop}
          onChange={noop}
          onBlur={noop}
        />
      </article>
    </>
  );
}
