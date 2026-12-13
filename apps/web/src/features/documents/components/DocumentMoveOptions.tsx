'use client';

import { CornerLeftUp, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { Project } from '@/lib/api/endpoints/projects';
import { documentMoveParents } from '../utils/documentMove';
import DocumentMoveOption from './DocumentMoveOption';

// The places of one project a page can move to: its top level and its pages. `project` is set
// for a project other than the page's own.
export default function DocumentMoveOptions({
  source,
  pages,
  project,
  onSelect,
}: {
  source: ProjectDocumentSummary;
  pages: ProjectDocumentSummary[];
  project?: Project;
  onSelect: (parent: ProjectDocumentSummary | null) => void;
}) {
  const t = useTranslations('documents');
  const name = (document: ProjectDocumentSummary) => document.title.trim() || t('untitled');
  const projectKeywords = project ? [project.name] : [];

  return (
    <>
      {(project || source.parentId !== null) && (
        <DocumentMoveOption
          value={`top-level:${project?.ref ?? ''}`}
          keywords={[t('topLevel'), ...projectKeywords]}
          icon={<CornerLeftUp className="size-3.5 rtl:-scale-x-100" />}
          title={t('topLevel')}
          onSelect={() => onSelect(null)}
        />
      )}
      {documentMoveParents(source, pages).map(({ page, ancestors }) => (
        <DocumentMoveOption
          key={page.id}
          value={String(page.id)}
          keywords={[name(page), ...projectKeywords]}
          icon={page.icon || <FileText className="size-3.5" />}
          title={name(page)}
          detail={ancestors.length > 0 ? ancestors.map(name).join(' / ') : undefined}
          onSelect={() => onSelect(page)}
        />
      ))}
    </>
  );
}
