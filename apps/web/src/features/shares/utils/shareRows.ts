import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { ProjectShares } from '@/lib/api/endpoints/share';
import {
  documentPath,
  issuePath,
  shareDocumentPath,
  shareIssuePath,
  shareViewPath,
  viewPath,
} from '@/utils/paths';
import type { ShareKind } from '../services/shares.service';

export type ShareExtra = 'fullDetails' | 'subpages' | 'linkedIssues';

export interface ShareRow {
  kind: ShareKind;
  id: number;
  title: string;
  // The page inside the app, and the public one the link opens.
  href: string;
  publicPath: string;
  extras: ShareExtra[];
  expiresAt: string | null;
  canRevoke: boolean;
  // False while sharing, or the project's Docs for a document, is turned off.
  opens: boolean;
}

export function shareRows(
  shares: ProjectShares,
  ws: string,
  { project: { ref, key, documentsEnabled }, sharingEnabled }: ProjectScaffold,
): ShareRow[] {
  const { issues, views, documents, canRevoke } = shares;
  return [
    ...documents.map((row): ShareRow => {
      const extras: ShareExtra[] = [];
      if (row.includeChildren) extras.push('subpages');
      if (row.includeIssues) extras.push('linkedIssues');
      return {
        kind: 'documents',
        id: row.id,
        title: row.title,
        href: documentPath(ws, ref, row.id),
        publicPath: shareDocumentPath(row.token),
        extras,
        expiresAt: row.expiresAt,
        canRevoke: canRevoke.documents,
        opens: sharingEnabled && documentsEnabled,
      };
    }),
    ...issues.map((row): ShareRow => ({
      kind: 'issues',
      id: row.id,
      title: `${key}-${row.sequence} ${row.title}`,
      href: issuePath(ws, ref, row.sequence),
      publicPath: shareIssuePath(row.token),
      extras: row.extended ? ['fullDetails'] : [],
      expiresAt: row.expiresAt,
      canRevoke: canRevoke.issues,
      opens: sharingEnabled,
    })),
    ...views.map((row): ShareRow => ({
      kind: 'views',
      id: row.id,
      title: row.name,
      href: viewPath(ws, ref, row.id),
      publicPath: shareViewPath(row.token),
      extras: row.extended ? ['fullDetails'] : [],
      expiresAt: row.expiresAt,
      canRevoke: canRevoke.views,
      opens: sharingEnabled,
    })),
  ];
}
