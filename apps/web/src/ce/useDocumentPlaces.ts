'use client';

import { LayoutTemplate } from 'lucide-react';
import { useTranslations } from 'next-intl';
import DocumentTemplatesPreview from '@/features/documents/components/templates/DocumentTemplatesPreview';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import type { DocumentPlaces, DocumentScope } from '@/utils/documentExtensions';

// A self-hosted instance lists a preview of the templates the hosted build and Pro keep, under
// Home in the Docs rail of a project and of the workspace, to the workspace's owner and admins,
// as those builds do. The hosted build returns its own places for the Docs of a project or of
// the workspace.
export default function useDocumentPlaces(_scope: DocumentScope): DocumentPlaces {
  const t = useTranslations('sections.previews.documentTemplates');
  const workspace = useCurrentWorkspace();
  if (!workspace) return { places: [], pending: true };
  if (workspace.role !== 'owner' && workspace.role !== 'admin') {
    return { places: [], pending: false };
  }
  return {
    places: [
      {
        slug: 'templates',
        label: t('title'),
        icon: LayoutTemplate,
        position: 'top',
        Component: DocumentTemplatesPreview,
      },
    ],
    pending: false,
  };
}
