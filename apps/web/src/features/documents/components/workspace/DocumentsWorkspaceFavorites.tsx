'use client';

import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentLinks } from '../../context/documentLinks';
import { compareDocuments } from '../../utils/documentList';
import DocumentsProjectKey from '../DocumentsProjectKey';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailGroup from '../rail/DocumentsRailGroup';
import DocumentsRailLink from '../rail/DocumentsRailLink';

// The favorite pages of every project, by title, each with its project's key.
export default function DocumentsWorkspaceFavorites({
  documents,
  activeId,
  refOf,
}: {
  documents: ProjectDocumentSummary[];
  activeId: number | null;
  refOf: (projectId: number) => string;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const favorites = documents
    .filter((document) => document.isFavorite)
    .sort((a, b) => compareDocuments(a, b, 'title', 'asc'));
  if (favorites.length === 0) return null;

  return (
    <DocumentsRailGroup label={t('favoritePages')}>
      {favorites.map((document) => {
        const ref = refOf(document.projectId);
        return (
          <DocumentsRailLink
            key={document.id}
            href={links.page(ref, document.id)}
            active={document.id === activeId}
            icon={<DocumentsRailIcon icon={document.icon} />}
            title={document.title.trim() || t('untitled')}
            detail={<DocumentsProjectKey projectKey={ref} className="max-w-16" />}
          />
        );
      })}
    </DocumentsRailGroup>
  );
}
