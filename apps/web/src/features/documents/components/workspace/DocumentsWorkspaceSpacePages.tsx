'use client';

import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import { useDocumentsQuery } from '@/services/documents.service';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { privateTreeIds } from '../../utils/documentTree';
import DocumentTree from '../rail/DocumentTree';
import DocumentsRailFailed from '../rail/DocumentsRailFailed';
import DocumentsRailLoading from '../rail/DocumentsRailLoading';

// A space's trees of shared and private pages in the Docs of the workspace's Home, as its own
// Docs show them. `emptyHint` says so when it has none.
export default function DocumentsWorkspaceSpacePages({
  space,
  activeId,
  locate,
  emptyHint = false,
  onLocated,
}: {
  space: WorkspaceDocumentsSpace;
  activeId: number | null;
  locate: boolean;
  emptyHint?: boolean;
  onLocated: () => void;
}) {
  const t = useTranslations('documents');
  // Read into the key the space's own Docs read.
  const tree = useDocumentsQuery(space.key);
  const documents = tree.data ?? [];
  const { can } = usePermissions(space.access);
  const { create } = useDocumentCreate(space.key);

  if (tree.isLoading) return <DocumentsRailLoading />;
  if (tree.isLoadingError) return <DocumentsRailFailed onRetry={() => void tree.refetch()} />;
  if (documents.length === 0) {
    return emptyHint ? (
      <p className="flex h-8 items-center ps-6 text-[13px] text-muted-foreground">
        {t('emptyTitle')}
      </p>
    ) : null;
  }

  const privateIds = privateTreeIds(documents);
  const pages = (isPrivate: boolean) => {
    const group = documents.filter((document) => privateIds.has(document.id) === isPrivate);
    if (group.length === 0) return null;
    return (
      <DocumentTree
        spaceKey={space.key}
        label={isPrivate ? t('privatePages') : space.name}
        documents={group}
        activeId={activeId}
        sortBy="position"
        sortDirection="asc"
        reorderEnabled={can('documents', 'edit')}
        privateTree={isPrivate}
        access={space.access}
        locate={locate}
        onCreate={(parentId, privatePage) => void create({ parentId, isPrivate: privatePage })}
        onLocated={onLocated}
      />
    );
  };
  return (
    <>
      {pages(false)}
      {pages(true)}
    </>
  );
}
