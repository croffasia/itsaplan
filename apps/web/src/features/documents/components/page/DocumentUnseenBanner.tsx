'use client';

import { useState } from 'react';
import { GitCompare } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import DocumentChangesDialog from '@/components/common/document-changes/DocumentChangesDialog';
import { useDocumentVisit } from '../../services/documents.service';
import DocumentBanner, { BANNER_BUTTON } from './DocumentBanner';

// Others changed the page since the viewer last had it open: who did, and what they changed.
export default function DocumentUnseenBanner({
  documentId,
  title,
}: {
  documentId: number;
  title: string;
}) {
  const t = useTranslations('documents.changes');
  const format = useFormatter();
  const unseen = useDocumentVisit(documentId);
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  if (!unseen || dismissed) return null;
  const names = unseen.editors.map((editor) => editor.name);

  return (
    <>
      <DocumentBanner
        icon={GitCompare}
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              className={BANNER_BUTTON}
              onClick={() => setOpen(true)}
            >
              {t('show')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={BANNER_BUTTON}
              onClick={() => setDismissed(true)}
            >
              {t('dismiss')}
            </Button>
          </>
        }
      >
        {names.length > 0 ? t('unseen', { names: format.list(names) }) : t('unseenAnyone')}
      </DocumentBanner>
      <DocumentChangesDialog
        documentId={documentId}
        title={title}
        from={unseen.from}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
