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
import DocumentsWorkspaceRailPinned from './DocumentsWorkspaceRailPinned';
import DocumentsWorkspaceSpaces from './DocumentsWorkspaceSpaces';

// The search results, or Home, the pinned pages of every space, then the workspace's own pages and
// each team with its own pages and its projects.
export default function DocumentsWorkspaceRailBody({
  workspace,
  search,
  results,
  activeKey,
  activeTeam,
  ownActive,
  homeActive,
  places,
  activeId,
  expanded,
  folded,
  locating,
  onToggle,
  onFold,
  onLocated,
}: {
  workspace: ReturnType<typeof useDocumentsOfWorkspace>;
  search: string;
  results: ProjectDocumentSummary[] | undefined;
  activeKey: string | null;
  activeTeam: string | null;
  ownActive: boolean;
  homeActive: boolean;
  places: ReactNode;
  activeId: number | null;
  expanded: Set<string>;
  folded: Set<string>;
  locating: number | null;
  onToggle: (spaceKey: string) => void;
  onFold: (spaceKey: string) => void;
  onLocated: () => void;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();

  if (workspace.loading) return <DocumentsRailLoading />;
  if (workspace.failed) return <DocumentsRailFailed onRetry={workspace.retry} />;
  if (workspace.spaces.length === 0) {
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
        keyOf={workspace.keyOf}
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
      <DocumentsWorkspaceRailPinned
        pages={workspace.pinned.map((card) => card.page)}
        activeId={activeId}
        keyOf={workspace.keyOf}
      />
      <DocumentsWorkspaceSpaces
        spaces={workspace.spaces}
        filled={workspace.filled}
        folded={folded}
        activeKey={activeKey}
        activeTeam={activeTeam}
        ownActive={ownActive}
        activeId={activeId}
        expanded={expanded}
        locating={locating}
        onToggle={onToggle}
        onFold={onFold}
        onLocated={onLocated}
      />
    </>
  );
}
