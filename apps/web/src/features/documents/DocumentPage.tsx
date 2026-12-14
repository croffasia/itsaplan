'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRecentDocuments } from '@/hooks/useDocumentNavigation';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/lib/api/core/client';
import { spaceKeyOf, type ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import DocumentView from './components/page/DocumentView';
import { useDocumentLinks } from './context/documentLinks';
import { useDocumentSpace, type DocumentsSpace } from './context/documentSpace';
import { useDocumentsSpaceKey } from './hooks/useDocumentsSpaceKey';
import { useDocumentsSearch } from './hooks/useDocumentsSearch';
import { useDocumentLocationQuery, useDocumentQuery } from './services/documents.service';

// One page beside the Docs rail. A page that moved to other Docs opens there, so a link made
// before the move still works. A missing page, or an id that is not one, returns to Docs home.
export default function DocumentPage() {
  const t = useTranslations('documents');
  const router = useRouter();
  const space = useDocumentSpace();
  const spaceKey = useDocumentsSpaceKey();
  const links = useDocumentLinks();
  const docsHome = links.home(spaceKey);
  const raw = Number(useParams<{ documentId: string }>().documentId);
  const documentId = Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  const [, setSearch] = useDocumentsSearch(spaceKey);
  const { visit } = useRecentDocuments(spaceKey);
  const documentQuery = useDocumentQuery(spaceKey, documentId);
  const missing = documentQuery.error instanceof ApiError && documentQuery.error.status === 404;
  // A page is read by its id alone, so one that moved loads here too, from its new space.
  const elsewhere =
    documentQuery.data !== undefined && space !== null && !inSpace(documentQuery.data, space);
  const lost = missing || elsewhere;
  const location = useDocumentLocationQuery(documentId ?? 0, documentId !== null && lost);
  // A location cached from an earlier visit is acted on only after this space lost the page and
  // the location was read again.
  const located = !location.isFetching;
  const movedTo =
    lost && located && location.data
      ? spaceKeyOf(location.data, () => location.data.projectRef ?? '')
      : undefined;
  const movedPath =
    documentId !== null && movedTo && movedTo !== spaceKey ? links.page(movedTo, documentId) : null;
  const notFound =
    documentId === null ||
    (missing && located && (location.isError || (location.isSuccess && !movedPath)));
  const document = documentQuery.isError ? undefined : documentQuery.data;
  useDocumentTitle(titlePath(space?.name, document && (document.title.trim() || t('untitled'))));

  useEffect(() => {
    if (documentId !== null) visit(documentId);
  }, [documentId, visit]);

  useEffect(() => {
    if (movedPath) router.replace(movedPath);
    else if (notFound) router.replace(docsHome);
  }, [movedPath, notFound, docsHome, router]);

  // While the page is looked up in other spaces, the "not found" error would flash first.
  if (documentId === null || movedPath || (lost && (location.isPending || !located))) {
    return null;
  }
  return (
    <DocumentView
      key={documentId}
      spaceKey={spaceKey}
      documentId={documentId}
      onBack={() => router.push(links.archived(spaceKey))}
      onCreated={() => setSearch('')}
      onDeleted={() => router.push(links.archived(spaceKey))}
    />
  );
}

function inSpace(document: ProjectDocumentSummary, space: DocumentsSpace): boolean {
  if (space.kind === 'project') return document.projectId === space.projectId;
  return document.projectId === null && document.teamId === space.teamId;
}
