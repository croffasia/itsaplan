'use client';

import type { Project } from '@/lib/api/endpoints/projects';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import DocumentsWorkspaceProjectItem from './DocumentsWorkspaceProjectItem';

export default function DocumentsWorkspaceNewPageItem({
  project,
  title,
  onPicked,
}: {
  project: Project;
  title?: string;
  onPicked: () => void;
}) {
  const { create, creating } = useDocumentCreate(project.ref);
  return (
    <DocumentsWorkspaceProjectItem
      project={project}
      disabled={creating}
      onSelect={() => {
        void create({ parentId: null, isPrivate: false, title });
        onPicked();
      }}
    />
  );
}
