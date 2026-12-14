import { useQueries } from '@tanstack/react-query';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useSession } from '@/lib/auth-client';
import { documentsQuery } from '@/services/documents.service';
import { viewerCan } from '@/utils/permissions';
import { useHomeDocumentSpaces } from '../context/documentLinks';
import { movesDocumentAway } from '../utils/documentAccess';

// Under Home, the page's own Docs and, when the user may take the page out of them, the other
// Docs they add pages to, each with its pages once loaded. Outside Home there are none.
export function useDocumentMoveTargets(spaceKey: string, source?: ProjectDocumentSummary) {
  const userId = useSession().data?.user.id ?? null;
  const spaces = useHomeDocumentSpaces();
  const current = spaces.find((space) => space.key === spaceKey);
  const leaves = !!source && !!current && movesDocumentAway(source, userId, current.access);
  const others = leaves
    ? spaces.filter(
        (space) => space.key !== spaceKey && viewerCan(space.access, 'documents', 'create'),
      )
    : [];
  const trees = useQueries({ queries: others.map((space) => documentsQuery(space.key)) });
  return {
    current,
    others: others.map((space, index) => ({ space, pages: trees[index]?.data })),
  };
}
