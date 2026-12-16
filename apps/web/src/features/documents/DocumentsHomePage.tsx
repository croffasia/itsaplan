'use client';

import { useDocumentPermissions } from './hooks/useDocumentPermissions';
import DocumentsHome from './components/home/DocumentsHome';
import { useDocumentCreate } from './hooks/useDocumentCreate';
import { useDocumentsSpaceKey } from './hooks/useDocumentsSpaceKey';
import { useDocumentsQuery } from '@/services/documents.service';

// Docs home of one project: inside the project, or under the workspace's Home beside the trees of
// all its projects.
export default function DocumentsHomePage() {
  const spaceKey = useDocumentsSpaceKey();
  const { can } = useDocumentPermissions();
  const documents = useDocumentsQuery(spaceKey);
  const { create, upload, creating } = useDocumentCreate(spaceKey);

  return (
    <DocumentsHome
      spaceKey={spaceKey}
      documents={documents.data ?? []}
      loading={documents.isLoading}
      canCreate={can('documents', 'create')}
      creating={creating}
      onCreate={() => void create({ parentId: null, isPrivate: false })}
      onUpload={(file) => void upload(file)}
    />
  );
}
