import { useTranslations } from 'next-intl';
import type { DocumentVisibility } from '@/lib/api/endpoints/documents';
import { useDocumentSpace } from '../context/documentSpace';

// Who sees a page of the open space, in words. The stock label of a public page names a project.
export function useDocumentAccessLabel() {
  const t = useTranslations('documents');
  const space = useDocumentSpace();
  return (visibility: DocumentVisibility) =>
    visibility === 'public' && space && space.kind !== 'project'
      ? t('access.everyoneIn', { project: space.name })
      : t(`access.state.${visibility}`);
}
