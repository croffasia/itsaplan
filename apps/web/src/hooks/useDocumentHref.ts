import type { DocumentSpace } from '@/lib/api/endpoints/documents';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { documentPath, homeTeamDocumentPath, homeWorkspaceDocumentPath } from '@/utils/paths';

// Where a page opens from a list outside its Docs: a project's page in its project, a page of a
// team's own Docs or of the workspace's under Home.
export function useDocumentHref() {
  const ws = useWorkspaceSlug();
  const projects = useProjectsQuery().data;
  const teams = useTeamsQuery().data;
  return (space: DocumentSpace, documentId: number) => {
    if (space.projectId !== null) {
      const ref = projects?.find((project) => project.id === space.projectId)?.ref ?? '';
      return documentPath(ws, ref, documentId);
    }
    if (space.teamId === null) return homeWorkspaceDocumentPath(ws, documentId);
    const teamRef = teams?.find((team) => team.id === space.teamId)?.ref ?? String(space.teamId);
    return homeTeamDocumentPath(ws, teamRef, documentId);
  };
}
