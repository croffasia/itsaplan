import { Building2, LockKeyhole, Users, type LucideIcon } from 'lucide-react';
import type { DocumentVisibility, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { viewerCan } from '@/utils/permissions';

// In Docs a globe means a public link, so a page the whole project opens shows a building.
export const DOCUMENT_ACCESS_ICON: Record<DocumentVisibility, LucideIcon> = {
  public: Building2,
  private: LockKeyhole,
  restricted: Users,
};

// The nearest ancestor (`ancestors` is root first) whose public link opens its subpages and
// reaches this page. The link walks down through public, active pages only, so a private
// or archived page in between stops it.
export function sharedThroughAncestor(
  ancestors: ProjectDocumentSummary[],
  sharedWithSubpages: ReadonlySet<number>,
): ProjectDocumentSummary | null {
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const ancestor = ancestors[i];
    if (ancestor.isPrivate || ancestor.archivedAt !== null) return null;
    if (sharedWithSubpages.has(ancestor.id)) return ancestor;
  }
  return null;
}

// A page is managed (archived, restored, deleted, handed over) by its owner or whoever runs its
// space: `isProjectOwner` is set for a team's or the workspace's Docs too (spaceAccessOf).
export function managesDocument(
  document: Pick<ProjectDocumentSummary, 'ownerUserId'>,
  userId: string | null,
  isProjectOwner: boolean,
): boolean {
  return userId !== null && (isProjectOwner || document.ownerUserId === userId);
}

// A page leaves its project for another one with the rights an archive takes, as the API asks:
// delete in Docs, and its owner or a project owner on a public page.
export function movesDocumentAway(
  document: Pick<ProjectDocumentSummary, 'ownerUserId' | 'isPrivate'>,
  userId: string | null,
  access: Pick<ProjectScaffold, 'viewer' | 'permissions'>,
): boolean {
  const projectOwner = access.viewer.role === 'owner';
  return (
    viewerCan(access, 'documents', 'delete') &&
    managesDocument(document, userId, projectOwner && !document.isPrivate)
  );
}
