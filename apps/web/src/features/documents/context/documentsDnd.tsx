'use client';

import { createContext, useContext } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { DocumentPlacement } from '../utils/documentMove';

// One page tree as a shared drag context sees it.
export interface DocumentDndTree {
  projectKey: string;
  byId: Map<number, ProjectDocumentSummary>;
  // Where a page, of this tree or another, lands when dropped on one of its rows.
  place: (source: ProjectDocumentSummary, event: DragEndEvent) => DocumentPlacement | null;
  // A drop inside the tree, as the tree handles it on its own.
  dragEnd: (event: DragEndEvent) => void;
}

type DocumentsDndScope = { register: (id: string, tree: DocumentDndTree | null) => void };

// Under Home every page tree is part of one drag context, so a page can be dropped into another
// project. Null inside one project, where each tree has a drag context of its own.
export const DocumentsDndContext = createContext<DocumentsDndScope | null>(null);

export function useDocumentsDndScope(): DocumentsDndScope | null {
  return useContext(DocumentsDndContext);
}
