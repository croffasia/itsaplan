'use client';

import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentChangesQuery } from '@/services/documents.service';
import DocumentChangesView from './DocumentChangesView';

// What changed on a page from version `from` to version `to`, the current one without it,
// loaded here.
export default function DocumentChangesLoader({
  documentId,
  from,
  to,
  toolbarClassName,
}: {
  documentId: number;
  from: number;
  to?: number;
  toolbarClassName?: string;
}) {
  const t = useTranslations('documents');
  const changes = useDocumentChangesQuery(documentId, from, to);

  if (changes.isError) {
    return (
      <div className="grid min-h-72 place-items-center px-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground">{t('changes.loadFailed')}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3"
            onClick={() => void changes.refetch()}
          >
            <RefreshCw />
            {t('reload')}
          </Button>
        </div>
      </div>
    );
  }
  if (!changes.data) {
    return (
      <div className="space-y-3 p-8" aria-hidden>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );
  }
  // A new pair of versions starts with every fold closed and no change picked.
  return (
    <DocumentChangesView
      key={`${changes.data.from.version}-${changes.data.to.version}`}
      changes={changes.data}
      toolbarClassName={toolbarClassName}
    />
  );
}
