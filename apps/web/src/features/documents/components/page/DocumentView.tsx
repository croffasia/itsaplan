'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { useDocumentPermissions } from '../../hooks/useDocumentPermissions';
import { useDocumentPlace } from '../../hooks/useDocumentPlace';
import { useHomeReadsWorkItems } from '@/hooks/useHomeReadsWorkItems';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { ApiError } from '@/lib/api/core/client';
import { qk } from '@/services/queryKeys';
import { useDocumentLinks } from '../../context/documentLinks';
import { useDocumentSpace } from '../../context/documentSpace';
import { spaceRevScope } from '../../utils/documentSpace';
import {
  useCreateDocument,
  useDeleteDocument,
  useDocumentQuery,
  useDuplicateDocument,
} from '../../services/documents.service';
import { useDocumentsQuery } from '@/services/documents.service';
import { documentAncestors } from '../../utils/documentTree';
import DocumentBreadcrumbs from './DocumentBreadcrumbs';
import DocumentEditor from './DocumentEditor';
import DocumentLoadError from './DocumentLoadError';
import DocumentLoadingState from '../DocumentLoadingState';
import DocumentTopBar from '../DocumentTopBar';

// One document in its editor, loaded by id: the documents page shows it, and so does
// the inbox beside a notification about it. A page it creates or copies opens on the
// documents page.
export default function DocumentView({
  spaceKey,
  documentId,
  commentId,
  onBack,
  onCreated,
  onDeleted,
}: {
  spaceKey: string;
  documentId: number;
  commentId?: string | null;
  onBack?: () => void;
  onCreated?: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const router = useRouter();
  const space = useDocumentSpace();
  const place = useDocumentPlace(spaceKey);
  const { can, isOwner } = useDocumentPermissions();
  const homeReads = useHomeReadsWorkItems();
  const documentQuery = useDocumentQuery(spaceKey, documentId);
  const allDocumentsQuery = useDocumentsQuery(spaceKey);
  const allArchivedDocumentsQuery = useDocumentsQuery(spaceKey, '', true);
  const createDocument = useCreateDocument(spaceKey);
  const deleteDocument = useDeleteDocument(spaceKey);
  const duplicateDocument = useDuplicateDocument(spaceKey);
  const canEdit = can('documents', 'edit');

  useLiveRefresh({
    scope: space ? spaceRevScope(space.key, space.projectId) : null,
    targets: [
      qk.documentLists(spaceKey),
      qk.document(spaceKey, documentId),
      qk.documentRevisions(spaceKey, documentId),
      qk.documentAssets(spaceKey, documentId),
      qk.documentComments(spaceKey, documentId),
      qk.documentIssueLinks(spaceKey, documentId),
      qk.documentSpaceSettings(spaceKey),
    ],
  });

  const create = async (parentId: number | null, isPrivate: boolean) => {
    try {
      const created = await createDocument.mutateAsync({ parentId, isPrivate });
      onCreated?.();
      router.push(links.page(spaceKey, created.id));
    } catch {
      // Mutation errors are reported by the shared query client.
    }
  };

  const document = documentQuery.data;
  if (documentQuery.isError || !space || !document) {
    return (
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <DocumentTopBar>
          <DocumentBreadcrumbs
            spaceKey={spaceKey}
            projectName={space?.name}
            documents={allDocumentsQuery.data ?? []}
            canCreate={can('documents', 'create')}
            loading={!documentQuery.isError}
            onCreate={(parentId, isPrivate) => void create(parentId, isPrivate)}
          />
        </DocumentTopBar>
        {documentQuery.isError ? (
          <DocumentLoadError
            spaceKey={spaceKey}
            notFound={documentQuery.error instanceof ApiError && documentQuery.error.status === 404}
            onRetry={() => void documentQuery.refetch()}
          />
        ) : (
          <DocumentLoadingState />
        )}
      </main>
    );
  }

  const authorNames = Object.fromEntries(space.people.map((a) => [a.userId, a.name]));
  const owner = space.people.find((candidate) => candidate.userId === document.ownerUserId);
  // A team's own page links the work items of the team's projects, the workspace's those of every
  // project. The API shows and links only those the person may read and edit.
  const ownSpace = space.kind !== 'project';
  const duplicate = async (title: string, version: number) => {
    try {
      const copy = await duplicateDocument.mutateAsync({
        documentId: document.id,
        version,
        title: t('copyTitle', { title: title.trim() || t('untitled') }),
        parentId: document.parentId,
      });
      router.push(links.page(spaceKey, copy.id));
    } catch {
      // Mutation errors are reported by the shared query client.
    }
  };

  return (
    <DialogPlaceProvider value={place}>
      <DocumentEditor
        key={document.id}
        spaceKey={spaceKey}
        projectName={space.name}
        document={document}
        ancestors={documentAncestors(document, [
          ...(allDocumentsQuery.data ?? []),
          ...(allArchivedDocumentsQuery.data ?? []),
        ])}
        documents={allDocumentsQuery.data ?? []}
        owner={owner ? { name: owner.name, image: owner.image } : null}
        authorNames={authorNames}
        canEdit={canEdit}
        canShare={canEdit}
        sharingEnabled={space.sharingEnabled}
        canReadWorkItems={ownSpace ? homeReads : can('work_items', 'read')}
        canLinkWorkItems={canEdit && (ownSpace || can('work_items', 'edit'))}
        isProjectOwner={isOwner}
        canCreate={can('documents', 'create')}
        canDelete={can('documents', 'delete')}
        commentId={commentId}
        onBack={onBack}
        onCreate={(parentId, isPrivate) => void create(parentId, isPrivate)}
        onDuplicate={duplicate}
        onDelete={async (version) => {
          await deleteDocument.mutateAsync({ documentId: document.id, version });
          onDeleted();
        }}
        onReload={async () => {
          const result = await documentQuery.refetch();
          if (result.isError) throw result.error;
          return result.data ?? null;
        }}
      />
    </DialogPlaceProvider>
  );
}
