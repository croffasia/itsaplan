'use client';

import { usePermissions } from '@/hooks/usePermissions';
import DocumentsHome from './components/home/DocumentsHome';
import { useDocumentCreate } from './hooks/useDocumentCreate';
import { useDocumentsProjectKey } from './hooks/useDocumentsProjectKey';
import { useDocumentsQuery } from '@/services/documents.service';

// Docs home of one project: inside the project, or under the workspace's Home beside the trees of
// all its projects.
export default function DocumentsHomePage() {
  const projectKey = useDocumentsProjectKey();
  const { can } = usePermissions();
  const documents = useDocumentsQuery(projectKey);
  const { create, upload, creating } = useDocumentCreate(projectKey);

  return (
    <DocumentsHome
      projectKey={projectKey}
      documents={documents.data ?? []}
      loading={documents.isLoading}
      canCreate={can('documents', 'create')}
      creating={creating}
      onCreate={() => void create({ parentId: null, isPrivate: false })}
      onUpload={(file) => void upload(file)}
    />
  );
}
