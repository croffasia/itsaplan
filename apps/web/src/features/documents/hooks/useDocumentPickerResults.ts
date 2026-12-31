import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentsQuery, useWorkspaceDocumentsSearchQuery } from '@/services/documents.service';
import { useLinkableDocumentsQuery } from '../services/documents.service';

// Where a page picker takes its pages from: one Docs (`space`), the Docs a work item or an
// initiative of a project links (`project`), or the pages of every Docs a workspace's Home shows
// that an initiative there can link (`workspace`).
export type DocumentPickerSource =
  | { kind: 'space'; key: string }
  | { kind: 'project'; key: string }
  | { kind: 'workspace'; id: number; projectIds: number[] };

// A project's pages first, then a team's own, then the workspace's.
function rank(page: ProjectDocumentSummary): number {
  if (page.projectId !== null) return 0;
  if (page.teamId !== null) return 1;
  return 2;
}

export function useDocumentPickerResults(source: DocumentPickerSource, q: string) {
  const inSpace = useDocumentsQuery(
    source.kind === 'space' ? source.key : null,
    q,
    false,
    true,
    true,
  );
  const linkable = useLinkableDocumentsQuery(source.kind === 'project' ? source.key : null, q);
  const inWorkspace = useWorkspaceDocumentsSearchQuery(
    source.kind === 'workspace' ? source.id : null,
    source.kind === 'workspace' ? source.projectIds : [],
    q,
    true,
    true,
  );
  const result = { space: inSpace, project: linkable, workspace: inWorkspace }[source.kind];
  return {
    pages: [...(result.data ?? [])].sort((a, b) => rank(a) - rank(b)),
    loading: result.isPending,
    failed: result.isError,
  };
}
