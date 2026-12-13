'use client';

import type { ReactNode } from 'react';
import { House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { homeDocumentsPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailEmpty from '../rail/DocumentsRailEmpty';
import DocumentsRailFailed from '../rail/DocumentsRailFailed';
import DocumentsRailLink from '../rail/DocumentsRailLink';
import DocumentsRailLoading from '../rail/DocumentsRailLoading';
import DocumentsRailResults from '../rail/DocumentsRailResults';
import DocumentsWorkspaceFavorites from './DocumentsWorkspaceFavorites';
import DocumentsWorkspaceTeams from './DocumentsWorkspaceTeams';

// The search results, or Home, the favorites of every project, then each project under its
// team, folded until opened.
export default function DocumentsWorkspaceRailBody({
  workspace,
  search,
  results,
  activeRef,
  activeTeam,
  homeActive,
  places,
  activeId,
  expanded,
  locating,
  onToggle,
  onLocated,
}: {
  workspace: ReturnType<typeof useDocumentsOfWorkspace>;
  search: string;
  results: ProjectDocumentSummary[] | undefined;
  activeRef: string | null;
  activeTeam: string | null;
  homeActive: boolean;
  places: ReactNode;
  activeId: number | null;
  expanded: Set<string>;
  locating: number | null;
  onToggle: (projectRef: string) => void;
  onLocated: () => void;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();

  if (workspace.loading) return <DocumentsRailLoading />;
  if (workspace.failed) return <DocumentsRailFailed onRetry={workspace.retry} />;
  if (workspace.projects.length === 0) {
    return (
      <DocumentsRailEmpty
        title={t('workspace.emptyTitle')}
        description={t('workspace.emptyHint')}
      />
    );
  }
  if (search) {
    return (
      <DocumentsRailResults
        query={search}
        results={results}
        activeId={activeId}
        refOf={workspace.refOf}
      />
    );
  }
  return (
    <>
      <DocumentsRailLink
        href={homeDocumentsPath(ws)}
        active={homeActive}
        icon={<DocumentsRailIcon icon={null} fallback={<House className="size-3.5" />} />}
        title={t('homeView')}
      />
      {places}
      <DocumentsWorkspaceFavorites
        documents={workspace.documents}
        activeId={activeId}
        refOf={workspace.refOf}
      />
      <DocumentsWorkspaceTeams
        projects={workspace.projects}
        activeRef={activeRef}
        activeTeam={activeTeam}
        activeId={activeId}
        expanded={expanded}
        locating={locating}
        onToggle={onToggle}
        onLocated={onLocated}
      />
    </>
  );
}
