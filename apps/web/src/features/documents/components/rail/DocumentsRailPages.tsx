'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  NewProjectDocumentInput,
  ProjectDocumentSummary,
} from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { useDocumentPermissions } from '../../hooks/useDocumentPermissions';
import { useDocumentLinks } from '../../context/documentLinks';
import { useDocumentsRailView } from '../../hooks/useDocumentsRailView';
import { comparePinnedFirst, documentMatchesFilters } from '../../utils/documentList';
import { privateTreeIds } from '../../utils/documentTree';
import DocumentTree from './DocumentTree';
import DocumentsRailEmpty from './DocumentsRailEmpty';
import DocumentsRailGroup from './DocumentsRailGroup';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailLink from './DocumentsRailLink';

// The pinned pages, then the space's pages and the private ones as two trees. Pages that only some
// people can open count as private, as in Move to, so a drag never crosses the two.
export default function DocumentsRailPages({
  spaceKey,
  documents,
  activeId,
  canCreate,
  creating,
  onCreate,
}: {
  spaceKey: string;
  documents: ProjectDocumentSummary[];
  activeId: number | null;
  canCreate: boolean;
  creating: boolean;
  onCreate: (input: NewProjectDocumentInput) => void;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const { can } = useDocumentPermissions();
  const view = useDocumentsRailView(spaceKey);
  const now = Date.now();
  const shown = documents.filter((document) =>
    documentMatchesFilters(document, view.creatorId, view.range, now),
  );

  if (shown.length === 0) {
    return (
      <DocumentsRailEmpty
        title={t('noFilterMatches')}
        action={
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-[13px]"
            onClick={view.clearFilters}
          >
            <X />
            {t('clearFilters')}
          </Button>
        }
      />
    );
  }

  const pinned = shown.filter((document) => document.isPinned).sort(comparePinnedFirst);
  const reorder = can('documents', 'edit') && view.sort === 'position' && view.filterCount === 0;
  const privateIds = privateTreeIds(shown);
  const tree = (label: string, isPrivate: boolean) => {
    const group = shown.filter((document) => privateIds.has(document.id) === isPrivate);
    if (group.length === 0 && isPrivate && view.filterCount > 0) return null;
    return (
      <DocumentsRailGroup
        label={label}
        create={
          canCreate
            ? {
                label: isPrivate ? t('newPrivatePage') : t('newPageInPages'),
                title: isPrivate ? t('newPrivatePage') : t('newDocument'),
                disabled: creating,
                onClick: () => onCreate({ parentId: null, isPrivate }),
              }
            : undefined
        }
      >
        {group.length > 0 && (
          <DocumentTree
            spaceKey={spaceKey}
            label={label}
            documents={group}
            activeId={activeId}
            sortBy={view.sort}
            sortDirection={view.direction}
            reorderEnabled={reorder}
            privateTree={isPrivate}
            onCreate={(parentId, isPrivate) => onCreate({ parentId, isPrivate })}
          />
        )}
      </DocumentsRailGroup>
    );
  };

  return (
    <>
      {pinned.length > 0 && (
        <DocumentsRailGroup label={t('pinnedPages')}>
          {pinned.map((document) => (
            <DocumentsRailLink
              key={document.id}
              href={links.page(spaceKey, document.id)}
              active={document.id === activeId}
              icon={<DocumentsRailIcon icon={document.icon} />}
              title={document.title.trim() || t('untitled')}
            />
          ))}
        </DocumentsRailGroup>
      )}
      {tree(t('pagesGroup'), false)}
      {tree(t('privatePages'), true)}
    </>
  );
}
