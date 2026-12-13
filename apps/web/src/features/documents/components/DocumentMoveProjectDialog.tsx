'use client';

import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { Project } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useDocumentsQuery } from '@/services/documents.service';
import { useDocumentLinks, useHomeDocumentProjects } from '../context/documentLinks';
import { useMoveDocumentToProject, useSharedDocumentIds } from '../services/documents.service';
import { documentSubpages, type DocumentPlacement } from '../utils/documentMove';

// Asks before a page moves to another project, where it loses its links to the old project's work
// items and initiatives, its pin and its public links. A move inside one project asks nothing.
export default function DocumentMoveProjectDialog({
  projectKey,
  document,
  target,
  placement,
  onClose,
}: {
  projectKey: string;
  document: ProjectDocumentSummary;
  target: Project;
  placement: DocumentPlacement;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const router = useRouter();
  const links = useDocumentLinks();
  const openId = Number(useParams<{ documentId?: string }>().documentId);
  const source = useHomeDocumentProjects().find(({ project }) => project.ref === projectKey);
  const userId = useSession().data?.user.id ?? null;
  const pages = useDocumentsQuery(projectKey).data ?? [];
  // The subpages the API takes along: the user's own and, for a project owner, public pages and
  // pages below a private one.
  const projectOwner = source?.access.viewer.role === 'owner';
  const privateIds = new Set(pages.filter((page) => page.isPrivate).map((page) => page.id));
  const movable = pages.filter(
    (page) =>
      page.ownerUserId === userId ||
      (projectOwner &&
        (!page.isPrivate || (page.parentId !== null && privateIds.has(page.parentId)))),
  );
  const subpages = documentSubpages(document.id, movable);
  const moved = [document, ...subpages];
  const sharedIds = useSharedDocumentIds(projectKey).data;
  const shared = moved.some((page) => sharedIds?.has(page.id));
  const move = useMoveDocumentToProject(projectKey);
  const title = document.title.trim() || t('untitled');

  return (
    <ConfirmDialog
      title={t('moveToProject.title', { project: target.name })}
      confirmLabel={t('moveToProject.confirm')}
      destructive={false}
      onConfirm={async () => {
        await move.mutateAsync({
          documentId: document.id,
          version: document.version,
          target,
          placement,
        });
        toast.success(t('moveToProject.moved', { project: target.name }));
        onClose();
        if (openId === document.id) router.replace(links.page(target.ref, document.id));
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('moveToProject.description', {
          title,
          count: subpages.length,
          source: source?.project.name ?? projectKey,
          b: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
        })}
        {moved.some((page) => page.isPinned) && ` ${t('moveToProject.unpinned')}`}
        {shared && ` ${t('moveToProject.unshared')}`}
        {document.isPrivate && ` ${t('moveToProject.private', { project: target.name })}`}
      </p>
    </ConfirmDialog>
  );
}
