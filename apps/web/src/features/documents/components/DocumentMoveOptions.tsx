'use client';

import { CornerLeftUp, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { WorkspaceDocumentsSpace } from '../hooks/useDocumentsOfWorkspace';
import { documentMoveParents } from '../utils/documentMove';
import DocumentMoveOption from './DocumentMoveOption';

// The places of one space a page can move to: its top level and its pages. `space` is set for
// Docs other than the page's own.
export default function DocumentMoveOptions({
  source,
  pages,
  space,
  onSelect,
}: {
  source: ProjectDocumentSummary;
  pages: ProjectDocumentSummary[];
  space?: WorkspaceDocumentsSpace;
  onSelect: (parent: ProjectDocumentSummary | null) => void;
}) {
  const t = useTranslations('documents');
  const name = (document: ProjectDocumentSummary) => document.title.trim() || t('untitled');
  const spaceKeywords = space ? [space.name] : [];

  return (
    <>
      {(space || source.parentId !== null) && (
        <DocumentMoveOption
          value={`top-level:${space?.key ?? ''}`}
          keywords={[t('topLevel'), ...spaceKeywords]}
          icon={<CornerLeftUp className="size-3.5 rtl:-scale-x-100" />}
          title={t('topLevel')}
          onSelect={() => onSelect(null)}
        />
      )}
      {documentMoveParents(source, pages).map(({ page, ancestors }) => (
        <DocumentMoveOption
          key={page.id}
          value={String(page.id)}
          keywords={[name(page), ...spaceKeywords]}
          icon={page.icon || <FileText className="size-3.5" />}
          title={name(page)}
          detail={ancestors.length > 0 ? ancestors.map(name).join(' / ') : undefined}
          onSelect={() => onSelect(page)}
        />
      ))}
    </>
  );
}
