'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useRecentDocuments } from '@/hooks/useDocumentNavigation';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/lib/api/core/client';
import DocumentView from './components/page/DocumentView';
import { useDocumentLinks } from './context/documentLinks';
import { useDocumentsProjectKey } from './hooks/useDocumentsProjectKey';
import { useDocumentsSearch } from './hooks/useDocumentsSearch';
import { useDocumentLocationQuery, useDocumentQuery } from './services/documents.service';

// One page beside the Docs rail. A page that moved to another project opens there, so a link made
// before the move still works. A missing page, or an id that is not one, returns to Docs home.
export default function DocumentPage() {
  const t = useTranslations('documents');
  const router = useRouter();
  const { project } = useShell();
  const projectKey = useDocumentsProjectKey();
  const links = useDocumentLinks();
  const docsHome = links.home(projectKey);
  const raw = Number(useParams<{ documentId: string }>().documentId);
  const documentId = Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  const [, setSearch] = useDocumentsSearch(projectKey);
  const { visit } = useRecentDocuments(projectKey);
  const documentQuery = useDocumentQuery(projectKey, documentId);
  const missing = documentQuery.error instanceof ApiError && documentQuery.error.status === 404;
  const location = useDocumentLocationQuery(documentId ?? 0, documentId !== null && missing);
  // A location cached from an earlier visit is acted on only after this project lost the page
  // and the location was read again.
  const located = !location.isFetching;
  const movedTo = missing && located ? location.data?.projectRef : undefined;
  const movedPath =
    documentId !== null && movedTo && movedTo !== projectKey
      ? links.page(movedTo, documentId)
      : null;
  const notFound =
    documentId === null ||
    (missing && located && (location.isError || (location.isSuccess && !movedPath)));
  const document = documentQuery.isError ? undefined : documentQuery.data;
  useDocumentTitle(
    titlePath(project?.project.name, document && (document.title.trim() || t('untitled'))),
  );

  useEffect(() => {
    if (documentId !== null) visit(documentId);
  }, [documentId, visit]);

  useEffect(() => {
    if (movedPath) router.replace(movedPath);
    else if (notFound) router.replace(docsHome);
  }, [movedPath, notFound, docsHome, router]);

  // While the page is looked up in other projects, the "not found" error would flash first.
  if (documentId === null || movedPath || (missing && (location.isPending || !located))) {
    return null;
  }
  return (
    <DocumentView
      key={documentId}
      projectKey={projectKey}
      documentId={documentId}
      onBack={() => router.push(links.archived(projectKey))}
      onCreated={() => setSearch('')}
      onDeleted={() => router.push(links.archived(projectKey))}
    />
  );
}
