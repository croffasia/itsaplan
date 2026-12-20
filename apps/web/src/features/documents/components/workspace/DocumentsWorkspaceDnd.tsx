'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, type DragEndEvent, type UniqueIdentifier } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { documentsQuery } from '@/services/documents.service';
import { viewerCan } from '@/utils/permissions';
import { useHomeDocumentSpaces } from '../../context/documentLinks';
import { DocumentsDndContext, type DocumentDndTree } from '../../context/documentsDnd';
import { useDocumentDndProps } from '../../hooks/useDocumentDndProps';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { useDocumentsWorkspaceTargets } from '../../hooks/useDocumentsWorkspaceTargets';
import {
  documentMoveToParent,
  spaceDropKey,
  type DocumentPlacement,
} from '../../utils/documentMove';
import DocumentMoveSpaceDialog from '../DocumentMoveSpaceDialog';
import DocumentDragOverlay from '../rail/DocumentDragOverlay';

interface SpaceMove {
  spaceKey: string;
  document: ProjectDocumentSummary;
  target: WorkspaceDocumentsSpace;
  placement: DocumentPlacement;
}

// The drag context of the Docs rail under Home. A drop inside a tree is the tree's own. A drop on
// a page or the row of other Docs asks before the page moves there.
export default function DocumentsWorkspaceDnd({ children }: { children: ReactNode }) {
  const t = useTranslations('documents');
  const queryClient = useQueryClient();
  const spaces = useHomeDocumentSpaces();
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
  const [pending, setPending] = useState<SpaceMove | null>(null);

  const { collisionDetection, coordinateGetter } = useDocumentsWorkspaceTargets();
  const treeOf = (id: UniqueIdentifier) =>
    [...trees.current.values()].find((tree) => tree.byId.has(Number(id)));
  const dndProps = useDocumentDndProps((id) => {
    const key = spaceDropKey(id);
    if (key) return spaces.find((space) => space.key === key)?.name ?? '';
    return treeOf(id)?.byId.get(Number(id))?.title ?? '';
  }, coordinateGetter);

  const ask = (move: Omit<SpaceMove, 'target'>, targetKey: string) => {
    const target = spaces.find((space) => space.key === targetKey);
    if (target && viewerCan(target.access, 'documents', 'create')) setPending({ ...move, target });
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
      if (to.spaceKey === from.spaceKey || otherTree) return;
      const placement = to.place(source, event);
      if (placement) ask({ spaceKey: from.spaceKey, document: source, placement }, to.spaceKey);
      return;
    }
    const key = spaceDropKey(over.id);
    if (!key || key === from.spaceKey) return;
    const pages = await queryClient.ensureQueryData(documentsQuery(key)).catch(() => null);
    if (!pages) {
      toast.error(t('loadFailed'));
      return;
    }
    ask(
      {
        spaceKey: from.spaceKey,
        document: source,
        placement: documentMoveToParent(source, null, pages),
      },
      key,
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
        <DocumentMoveSpaceDialog
          spaceKey={pending.spaceKey}
          document={pending.document}
          target={pending.target}
          placement={pending.placement}
          onClose={() => setPending(null)}
        />
      )}
    </DocumentsDndContext.Provider>
  );
}
