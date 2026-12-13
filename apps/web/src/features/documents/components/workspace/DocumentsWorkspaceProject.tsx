'use client';

import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import { useDocumentsQuery } from '@/services/documents.service';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsProject } from '../../hooks/useDocumentsOfWorkspace';
import { privateTreeIds } from '../../utils/documentTree';
import DocumentTree from '../rail/DocumentTree';
import DocumentsRailFailed from '../rail/DocumentsRailFailed';
import DocumentsRailLoading from '../rail/DocumentsRailLoading';
import DocumentsWorkspaceProjectRow from './DocumentsWorkspaceProjectRow';

// A project in the Docs of the workspace's Home, and while it is open, its own trees of shared
// and private pages as its Docs show them.
export default function DocumentsWorkspaceProject({
  place,
  activeId,
  expanded,
  locate,
  onToggle,
  onLocated,
}: {
  place: WorkspaceDocumentsProject;
  activeId: number | null;
  expanded: boolean;
  locate: boolean;
  onToggle: () => void;
  onLocated: () => void;
}) {
  const t = useTranslations('documents');
  const { project, access } = place;
  // The tree loads when the project opens, into the key its own Docs read.
  const tree = useDocumentsQuery(project.ref, '', false, expanded);
  const documents = tree.data ?? [];
  const { can } = usePermissions(access);
  const { create, creating } = useDocumentCreate(project.ref);

  const privateIds = privateTreeIds(documents);
  const pages = (isPrivate: boolean) => {
    const group = documents.filter((document) => privateIds.has(document.id) === isPrivate);
    if (group.length === 0) return null;
    return (
      <DocumentTree
        projectKey={project.ref}
        label={isPrivate ? t('privatePages') : project.name}
        documents={group}
        activeId={activeId}
        sortBy="position"
        sortDirection="asc"
        reorderEnabled={can('documents', 'edit')}
        privateTree={isPrivate}
        access={access}
        locate={locate}
        onCreate={(parentId, privatePage) => void create({ parentId, isPrivate: privatePage })}
        onLocated={onLocated}
      />
    );
  };

  return (
    <section>
      <DocumentsWorkspaceProjectRow
        project={project}
        expanded={expanded}
        canCreate={can('documents', 'create')}
        creating={creating}
        onToggle={onToggle}
        onCreate={() => void create({ parentId: null, isPrivate: false })}
      />
      {expanded && (
        <div className="ps-3.5">
          {tree.isLoading && <DocumentsRailLoading />}
          {tree.isLoadingError && <DocumentsRailFailed onRetry={() => void tree.refetch()} />}
          {tree.isSuccess &&
            (documents.length === 0 ? (
              <p className="flex h-8 items-center ps-6 text-[13px] text-muted-foreground">
                {t('emptyTitle')}
              </p>
            ) : (
              <>
                {pages(false)}
                {pages(true)}
              </>
            ))}
        </div>
      )}
    </section>
  );
}
