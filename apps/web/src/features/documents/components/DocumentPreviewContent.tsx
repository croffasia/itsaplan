import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentQuery } from '../services/documents.service';
import DocumentReadView from './DocumentReadView';

// One Docs page, read only, as its Docs show it.
export default function DocumentPreviewContent({
  spaceKey,
  documentId,
}: {
  spaceKey: string;
  documentId: number;
}) {
  const t = useTranslations('documents');
  const query = useDocumentQuery(spaceKey, documentId);
  const page = query.data;

  if (query.isLoading)
    return (
      <div className="mx-auto max-w-220 space-y-3 px-[clamp(1rem,4vw,3.5rem)] pt-12" aria-hidden>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="mt-8 h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );

  if (!page)
    return (
      <div className="grid h-full place-items-center text-center">
        <div>
          <p className="text-sm text-muted-foreground">{t('pageLoadFailed')}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            <RefreshCw />
            {t('reload')}
          </Button>
        </div>
      </div>
    );

  return (
    <article className="pb-16">
      <DocumentReadView spaceKey={spaceKey} document={page} wideColumn />
    </article>
  );
}
