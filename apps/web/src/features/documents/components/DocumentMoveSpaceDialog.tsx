'use client';

import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useSession } from '@/lib/auth-client';
import { useDocumentsQuery } from '@/services/documents.service';
import { emphasis } from '@/utils/emphasis';
import { useDocumentLinks, useHomeDocumentSpaces } from '../context/documentLinks';
import { useDocumentPlace } from '../hooks/useDocumentPlace';
import type { WorkspaceDocumentsSpace } from '../hooks/useDocumentsOfWorkspace';
import { useMoveDocumentToSpace, useSharedDocumentIds } from '../services/documents.service';
import { documentSubpages, type DocumentPlacement } from '../utils/documentMove';

// Asks before a page moves to other Docs, where it keeps only its links to work items those Docs
// hold and loses its pin and its public links. A move inside one space asks nothing.
export default function DocumentMoveSpaceDialog({
  spaceKey,
  document,
  target,
  placement,
  onClose,
}: {
  spaceKey: string;
  document: ProjectDocumentSummary;
  target: WorkspaceDocumentsSpace;
  placement: DocumentPlacement;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const router = useRouter();
  const links = useDocumentLinks();
  const place = useDocumentPlace(spaceKey);
  const openId = Number(useParams<{ documentId?: string }>().documentId);
  const source = useHomeDocumentSpaces().find((space) => space.key === spaceKey);
  const userId = useSession().data?.user.id ?? null;
  const pages = useDocumentsQuery(spaceKey).data ?? [];
  // The subpages the API takes along: the user's own and, for whoever runs the space, public
  // pages and pages below a private one.
  const spaceOwner = source?.access.viewer.role === 'owner';
  const privateIds = new Set(pages.filter((page) => page.isPrivate).map((page) => page.id));
  const movable = pages.filter(
    (page) =>
      page.ownerUserId === userId ||
      (spaceOwner &&
        (!page.isPrivate || (page.parentId !== null && privateIds.has(page.parentId)))),
  );
  const subpages = documentSubpages(document.id, movable);
  const moved = [document, ...subpages];
  const sharedIds = useSharedDocumentIds(spaceKey).data;
  const shared = moved.some((page) => sharedIds?.has(page.id));
  // A page moved under a private parent takes the parent's access.
  const targetPages = useDocumentsQuery(target.key).data;
  const privateParent = targetPages?.find(
    (page) => page.id === placement.parentId && page.isPrivate,
  );
  const move = useMoveDocumentToSpace(spaceKey);
  const title = document.title.trim() || t('untitled');

  return (
    <ConfirmDialog
      title={t('moveToProject.title')}
      scope={place && <DialogPlaceName {...place} />}
      confirmLabel={t('moveToProject.confirm')}
      destructive={false}
      onConfirm={async () => {
        await move.mutateAsync({
          documentId: document.id,
          version: document.version,
          target: {
            key: target.key,
            projectId: target.project?.id,
            teamId: target.kind === 'team' ? (target.teamId ?? undefined) : undefined,
          },
          placement,
        });
        toast.success(t('moveToProject.moved', { project: target.name }));
        onClose();
        if (openId === document.id) router.replace(links.page(target.key, document.id));
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('moveToProject.description', {
          title,
          count: subpages.length,
          target: target.name,
          ...emphasis,
        })}
        {moved.some((page) => page.isPinned) && ` ${t('moveToProject.unpinned')}`}
        {shared && ` ${t('moveToProject.unshared')}`}
        {privateParent ? (
          <>
            {' '}
            {t.rich('moveToProject.takesParentAccess', {
              title: privateParent.title.trim() || t('untitled'),
              ...emphasis,
            })}
          </>
        ) : (
          document.isPrivate && ` ${t('moveToProject.private', { project: target.name })}`
        )}
      </p>
    </ConfirmDialog>
  );
}
