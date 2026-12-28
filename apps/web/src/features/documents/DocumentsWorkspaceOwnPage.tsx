'use client';

import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import DocumentsWorkspaceHome from './components/workspace/DocumentsWorkspaceHome';
import { useDocumentsOfWorkspace } from './hooks/useDocumentsOfWorkspace';

// Docs home of the workspace's own pages, without those of its teams and projects.
export default function DocumentsWorkspaceOwnPage() {
  const t = useTranslations('documents');
  const docs = useDocumentsOfWorkspace({ ownOnly: true });
  const workspaceName = useCurrentWorkspace()?.name ?? '';
  useDocumentTitle(titlePath(t('title'), workspaceName));

  return (
    <DocumentsWorkspaceHome
      current={workspaceName}
      subtitle={t('workspace.ownSubtitle')}
      docs={docs}
    />
  );
}
