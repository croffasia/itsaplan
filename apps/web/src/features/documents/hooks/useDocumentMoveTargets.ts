import { useQueries } from '@tanstack/react-query';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useSession } from '@/lib/auth-client';
import { documentsQuery } from '@/services/documents.service';
import { viewerCan } from '@/utils/permissions';
import { useHomeDocumentProjects } from '../context/documentLinks';
import { movesDocumentAway } from '../utils/documentAccess';

// Under Home, the page's own project and, when the user may take the page out of it, the other
// projects they add pages to, each with its pages once loaded. Outside Home there is no project.
export function useDocumentMoveTargets(projectKey: string, source?: ProjectDocumentSummary) {
  const userId = useSession().data?.user.id ?? null;
  const homeProjects = useHomeDocumentProjects();
  const current = homeProjects.find(({ project }) => project.ref === projectKey);
  const leaves = !!source && !!current && movesDocumentAway(source, userId, current.access);
  const others = leaves
    ? homeProjects.filter(
        ({ project, access }) =>
          project.ref !== projectKey && viewerCan(access, 'documents', 'create'),
      )
    : [];
  const trees = useQueries({ queries: others.map(({ project }) => documentsQuery(project.ref)) });
  return {
    current: current?.project,
    others: others.map(({ project }, index) => ({ project, pages: trees[index]?.data })),
  };
}
