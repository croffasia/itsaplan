'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, type DragEndEvent, type UniqueIdentifier } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { Project } from '@/lib/api/endpoints/projects';
import { documentsQuery } from '@/services/documents.service';
import { viewerCan } from '@/utils/permissions';
import { useHomeDocumentProjects } from '../../context/documentLinks';
import { DocumentsDndContext, type DocumentDndTree } from '../../context/documentsDnd';
import { useDocumentDndProps } from '../../hooks/useDocumentDndProps';
import { useDocumentsWorkspaceTargets } from '../../hooks/useDocumentsWorkspaceTargets';
import {
  documentMoveToParent,
  projectDropRef,
  type DocumentPlacement,
} from '../../utils/documentMove';
import DocumentMoveProjectDialog from '../DocumentMoveProjectDialog';
import DocumentDragOverlay from '../rail/DocumentDragOverlay';

interface ProjectMove {
  projectKey: string;
  document: ProjectDocumentSummary;
  target: Project;
  placement: DocumentPlacement;
}

// The drag context of the Docs rail under Home. A drop inside a tree is the tree's own. A drop on
// a page or the row of another project asks before the page moves there.
export default function DocumentsWorkspaceDnd({ children }: { children: ReactNode }) {
  const t = useTranslations('documents');
  const queryClient = useQueryClient();
  const projects = useHomeDocumentProjects();
  const trees = useRef(new Map<string, DocumentDndTree>());
  const scope = useMemo(
    () => ({
      register: (id: string, tree: DocumentDndTree | null) => {
        if (tree) trees.current.set(id, tree);
        else trees.current.delete(id);
      },
    }),
    [],
  );
  const [pending, setPending] = useState<ProjectMove | null>(null);

  const { collisionDetection, coordinateGetter } = useDocumentsWorkspaceTargets();
  const treeOf = (id: UniqueIdentifier) =>
    [...trees.current.values()].find((tree) => tree.byId.has(Number(id)));
  const dndProps = useDocumentDndProps((id) => {
    const ref = projectDropRef(id);
    if (ref) return projects.find(({ project }) => project.ref === ref)?.project.name ?? '';
    return treeOf(id)?.byId.get(Number(id))?.title ?? '';
  }, coordinateGetter);

  const ask = (move: Omit<ProjectMove, 'target'>, targetRef: string) => {
    const target = projects.find(({ project }) => project.ref === targetRef);
    if (target && viewerCan(target.access, 'documents', 'create')) {
      setPending({ ...move, target: target.project });
    }
  };

  const dragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const from = treeOf(active.id);
    const source = from?.byId.get(Number(active.id));
    if (!from || !source || !over || active.id === over.id) return;
    const to = treeOf(over.id);
    if (to === from) return from.dragEnd(event);
    if (to) {
      const otherTree = over.data.current?.privateTree !== active.data.current?.privateTree;
      if (to.projectKey === from.projectKey || otherTree) return;
      const placement = to.place(source, event);
      if (placement)
        ask({ projectKey: from.projectKey, document: source, placement }, to.projectKey);
      return;
    }
    const ref = projectDropRef(over.id);
    if (!ref || ref === from.projectKey) return;
    const pages = await queryClient.ensureQueryData(documentsQuery(ref)).catch(() => null);
    if (!pages) {
      toast.error(t('loadFailed'));
      return;
    }
    ask(
      {
        projectKey: from.projectKey,
        document: source,
        placement: documentMoveToParent(source, null, pages),
      },
      ref,
    );
  };

  return (
    <DocumentsDndContext.Provider value={scope}>
      <DndContext
        {...dndProps}
        collisionDetection={collisionDetection}
        onDragEnd={(event) => void dragEnd(event)}
      >
        {children}
        <DocumentDragOverlay />
      </DndContext>
      {pending && (
        <DocumentMoveProjectDialog
          projectKey={pending.projectKey}
          document={pending.document}
          target={pending.target}
          placement={pending.placement}
          onClose={() => setPending(null)}
        />
      )}
    </DocumentsDndContext.Provider>
  );
}
