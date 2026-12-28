'use client';

import { useTranslations } from 'next-intl';
import type { DocumentSpace, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentLinks } from '../../context/documentLinks';
import DocumentsSpaceLabel from '../DocumentsSpaceLabel';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailGroup from '../rail/DocumentsRailGroup';
import DocumentsRailLink from '../rail/DocumentsRailLink';

// The pinned pages of every space, space by space in pin order, each with the key or name of its
// space.
export default function DocumentsWorkspaceRailPinned({
  pages,
  activeId,
  keyOf,
}: {
  pages: ProjectDocumentSummary[];
  activeId: number | null;
  keyOf: (space: DocumentSpace) => string;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  if (pages.length === 0) return null;

  return (
    <DocumentsRailGroup label={t('pinnedPages')}>
      {pages.map((document) => {
        const spaceKey = keyOf(document);
        return (
          <DocumentsRailLink
            key={document.id}
            href={links.page(spaceKey, document.id)}
            active={document.id === activeId}
            icon={<DocumentsRailIcon icon={document.icon} />}
            title={document.title.trim() || t('untitled')}
            detail={<DocumentsSpaceLabel spaceKey={spaceKey} className="max-w-16" />}
          />
        );
      })}
    </DocumentsRailGroup>
  );
}
