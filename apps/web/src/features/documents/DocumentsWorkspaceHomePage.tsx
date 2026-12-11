'use client';

import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import DocumentsWorkspaceHome from './components/workspace/DocumentsWorkspaceHome';
import { useDocumentsOfWorkspace } from './hooks/useDocumentsOfWorkspace';

export default function DocumentsWorkspaceHomePage() {
  const t = useTranslations('documents');
  const docs = useDocumentsOfWorkspace();
  const workspaceName = useCurrentWorkspace()?.name ?? '';

  return (
    <DocumentsWorkspaceHome
      subtitle={t('workspace.subtitle', { workspace: workspaceName })}
      docs={docs}
    />
  );
}
