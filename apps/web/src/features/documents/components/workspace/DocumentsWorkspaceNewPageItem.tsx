'use client';

import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceSpaceItem from './DocumentsWorkspaceSpaceItem';

export default function DocumentsWorkspaceNewPageItem({
  space,
  title,
  onPicked,
}: {
  space: WorkspaceDocumentsSpace;
  title?: string;
  onPicked: () => void;
}) {
  const { create, creating } = useDocumentCreate(space.key);
  return (
    <DocumentsWorkspaceSpaceItem
      space={space}
      disabled={creating}
      onSelect={() => {
        void create({ parentId: null, isPrivate: false, title });
        onPicked();
      }}
    />
  );
}
