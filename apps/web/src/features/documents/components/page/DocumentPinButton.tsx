'use client';

import { Pin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import { cn } from '@/lib/utils';
import { useDocumentPin } from '../../hooks/useDocumentPin';
import DocumentIconButton from '../DocumentIconButton';

// Puts the page on the Docs home or takes it off. A private page is off: the home is shared. The
// button then stays hoverable, so its tooltip says why.
export default function DocumentPinButton({
  projectKey,
  document,
}: {
  projectKey: string;
  document: ProjectDocument;
}) {
  const t = useTranslations('documents');
  const pin = useDocumentPin(projectKey);
  const pinned = document.isPinned;

  if (document.isPrivate) {
    return (
      <DocumentIconButton label={t('pinPrivateHint')} aria-disabled className="opacity-50">
        <Pin />
      </DocumentIconButton>
    );
  }
  return (
    <DocumentIconButton
      label={pinned ? t('unpinPage') : t('pinPage')}
      aria-pressed={pinned}
      disabled={pin.pending}
      onClick={() => pin.setPinned(document, !pinned)}
    >
      <Pin className={cn(pinned && 'fill-current')} />
    </DocumentIconButton>
  );
}
