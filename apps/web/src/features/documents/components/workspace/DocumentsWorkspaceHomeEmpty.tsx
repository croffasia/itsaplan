'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { viewerCan } from '@/utils/permissions';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsEmptyArt from '../home/DocumentsEmptyArt';
import DocumentsWorkspaceHomeEmptyActions from './DocumentsWorkspaceHomeEmptyActions';

// A workspace's or team's Docs home with no pages: what Docs are and the ways to add the first
// one, in the spaces the user may add pages to.
export default function DocumentsWorkspaceHomeEmpty({
  spaces,
}: {
  spaces: WorkspaceDocumentsSpace[];
}) {
  const t = useTranslations('documents');
  const creatable = spaces.filter(({ access }) => viewerCan(access, 'documents', 'create'));
  let title = t('emptyTitle');
  let description = t('home.emptyReadOnly');
  if (spaces.length === 0) {
    title = t('workspace.emptyTitle');
    description = t('workspace.emptyHint');
  } else if (creatable.length > 0) {
    description = t('emptyDescription');
  }

  return (
    <EmptyState
      art={<DocumentsEmptyArt />}
      title={title}
      description={description}
      docs="docs-pages"
    >
      {creatable.length > 0 && <DocumentsWorkspaceHomeEmptyActions creatable={creatable} />}
    </EmptyState>
  );
}
