import type { UseQueryResult } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentRevision } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import DocumentChangesLoader from '@/components/common/document-changes/DocumentChangesLoader';
import DocumentCover from '../DocumentCover';
import DocumentMarkdownEditor from '../DocumentMarkdownEditor';
import DocumentHistoryPreviewHeader from './DocumentHistoryPreviewHeader';

const noop = () => undefined;

export default function DocumentHistoryPreview({
  revision,
  version,
  previousVersion,
  comparing,
  authorNames,
  canRestore,
  restoringRevisionId,
  restoreFailed,
  disabled,
  onCompare,
  onRestore,
}: {
  revision: UseQueryResult<ProjectDocumentRevision>;
  version: number;
  // The version saved before the one shown, null for the first.
  previousVersion: number | null;
  comparing: boolean;
  authorNames: Record<string, string>;
  canRestore: boolean;
  restoringRevisionId: number | null;
  restoreFailed: boolean;
  disabled: boolean;
  onCompare: (comparing: boolean) => void;
  onRestore: (revisionId: number) => void;
}) {
  const t = useTranslations('documents');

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

  return (
    <>
      <DocumentHistoryPreviewHeader
        selected={selected}
        version={version}
        authorNames={authorNames}
        canCompare={previousVersion !== null}
        comparing={comparing}
        canRestore={canRestore}
        restoring={restoringRevisionId === selected.id}
        disabled={disabled}
        onCompare={onCompare}
        onRestore={() => onRestore(selected.id)}
      />
      {restoreFailed && (
        <p
          className="mx-8 mb-5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {t('saveFailed')}
        </p>
      )}
      {comparing && previousVersion !== null ? (
        <DocumentChangesLoader
          documentId={selected.documentId}
          from={previousVersion}
          to={selected.version}
          toolbarClassName="top-10 h-10 px-8"
        />
      ) : (
        <article className="max-w-3xl px-8 pt-2 pb-8">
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
      )}
    </>
  );
}
