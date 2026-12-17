import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';

export function documentAncestors(
  document: ProjectDocumentSummary,
  documents: ProjectDocumentSummary[],
): ProjectDocumentSummary[] {
  const byId = new Map(documents.map((item) => [item.id, item]));
  const seen = new Set<number>([document.id]);
  const ancestors: ProjectDocumentSummary[] = [];
  let parentId = document.parentId;

  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    ancestors.unshift(parent);
    parentId = parent.parentId;
  }

  return ancestors;
}

// A page whose parent is not in the list counts as a top-level page, as in the
// page tree.
export function documentChildren(
  parentId: number | null,
  documents: ProjectDocumentSummary[],
): ProjectDocumentSummary[] {
  const ids = new Set(documents.map((item) => item.id));
  const visibleParentId = (item: ProjectDocumentSummary) =>
    item.parentId !== null && ids.has(item.parentId) ? item.parentId : null;
  return documents
    .filter((item) => visibleParentId(item) === parentId)
    .sort((a, b) => a.position - b.position || a.id - b.id);
}

export function documentBranchIds(documents: ProjectDocumentSummary[]): number[] {
  const ids = new Set(documents.map((item) => item.id));
  const branchIds = new Set<number>();
  for (const { parentId } of documents) {
    if (parentId !== null && ids.has(parentId)) branchIds.add(parentId);
  }
  return [...branchIds];
}

// The rail's private tree: pages under a private top-level page. A private page under a shared
// one stays under it in the shared tree. A page whose parent is not in the list is a top-level
// page, as in documentChildren.
export function privateTreeIds(documents: ProjectDocumentSummary[]): Set<number> {
  const byId = new Map(documents.map((item) => [item.id, item]));
  const ids = new Set<number>();
  for (const document of documents) {
    let top = document;
    const seen = new Set<number>([top.id]);
    while (top.parentId !== null && byId.has(top.parentId) && !seen.has(top.parentId)) {
      top = byId.get(top.parentId)!;
      seen.add(top.id);
    }
    if (top.isPrivate) ids.add(document.id);
  }
  return ids;
}
