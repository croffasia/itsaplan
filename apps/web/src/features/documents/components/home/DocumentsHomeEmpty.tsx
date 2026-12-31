'use client';

import { LoaderCircle, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import DocumentsEmptyArt from './DocumentsEmptyArt';
import type { DocumentsHomeActions } from './DocumentsHomeHeader';
import DocumentsUploadButton from './DocumentsUploadButton';

// The home of a project with no pages: what Docs are and the ways to add the first one. Without
// actions for a viewer who may not create pages.
export default function DocumentsHomeEmpty({ actions }: { actions?: DocumentsHomeActions }) {
  const t = useTranslations('documents');

  return (
    <EmptyState
      art={<DocumentsEmptyArt />}
      title={t('emptyTitle')}
      description={actions ? t('emptyDescription') : t('home.emptyReadOnly')}
      docs="docs-pages"
    >
      {actions && (
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            size="sm"
            className="shadow-none"
            disabled={actions.creating}
            onClick={actions.onCreate}
          >
            {actions.creating ? <LoaderCircle className="animate-spin" /> : <Plus />}
            {t('newDocument')}
          </Button>
          <DocumentsUploadButton disabled={actions.creating} onUpload={actions.onUpload} />
        </div>
      )}
    </EmptyState>
  );
}
