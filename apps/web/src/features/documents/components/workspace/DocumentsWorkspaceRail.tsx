'use client';

import { useEffect, useMemo, useState } from 'react';
import { useDocumentPlaces } from '@/cloud';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentNavigation } from '@/hooks/useDocumentNavigation';
import { teamSpaceKey, workspaceSpaceKey } from '@/lib/api/endpoints/documents';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPlacePath } from '@/utils/paths';
import { viewerCan } from '@/utils/permissions';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import { useDocumentsSearch } from '../../hooks/useDocumentsSearch';
import { useWorkspaceDocumentsSearchQuery } from '@/services/documents.service';
import DocumentsRailFooter from '../rail/DocumentsRailFooter';
import DocumentsRailFrame from '../rail/DocumentsRailFrame';
import DocumentsRailPlaceLinks from '../rail/DocumentsRailPlaceLinks';
import DocumentsRailSearch from '../rail/DocumentsRailSearch';
import DocumentsWorkspaceRailBody from './DocumentsWorkspaceRailBody';
import DocumentsWorkspaceRailHeader from './DocumentsWorkspaceRailHeader';

const NO_FOLDS: { folded: string[] } = { folded: [] };

// The rail of the workspace's Docs. The space of the open page opens with it, and the workspace
// or team it is in unfolds. Folded teams are kept for the session.
export default function DocumentsWorkspaceRail({
  workspace,
  activeKey,
  activeTeam,
  ownActive,
  activePlace,
  activeId,
  open,
  shown,
  onOpenChange,
}: {
  workspace: ReturnType<typeof useDocumentsOfWorkspace>;
  activeKey: string | null;
  activeTeam: string | null;
  ownActive: boolean;
  activePlace: string | null;
  activeId: number | null;
  open: boolean;
  shown: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { spaces } = workspace;
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const { places } = useDocumentPlaces({ kind: 'workspace' });
  const placeHref = (slug: string) => homeDocumentsPlacePath(ws, slug);
  const [search, setSearch] = useDocumentsSearch('');
  const term = useDebouncedValue(search.trim(), 250);
  const results = useWorkspaceDocumentsSearchQuery(
    workspaceId,
    spaces.flatMap((space) => (space.project ? [space.project.id] : [])),
    term,
  );
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(activeKey ? [activeKey] : []),
  );
  const expand = (key: string) => {
    if (!expanded.has(key)) setExpanded(new Set([...expanded, key]));
  };
  const [revealed, setRevealed] = useState(activeKey);
  if (activeKey !== revealed) {
    setRevealed(activeKey);
    if (activeKey) expand(activeKey);
  }

  const [folds, setFolds] = useDocumentNavigation(
    workspaceId !== null ? workspaceSpaceKey(workspaceId) : null,
    'folded',
    NO_FOLDS,
  );
  const folded = useMemo(() => new Set(folds.folded), [folds.folded]);
  const fold = (key: string) =>
    setFolds((previous) => ({
      folded: previous.folded.includes(key)
        ? previous.folded.filter((one) => one !== key)
        : [...previous.folded, key],
    }));
  const activeSpace = spaces.find((space) => space.key === activeKey);
  const activeGroup =
    activeSpace &&
    (activeSpace.teamId === null ? activeSpace.key : teamSpaceKey(activeSpace.teamId));
  useEffect(() => {
    if (!activeGroup) return;
    setFolds((previous) =>
      previous.folded.includes(activeGroup)
        ? { folded: previous.folded.filter((one) => one !== activeGroup) }
        : previous,
    );
  }, [activeGroup, setFolds]);

  // The open page to scroll to, once its space and branches are expanded.
  const [locating, setLocating] = useState<number | null>(null);
  const locate = () => {
    if (activeKey === null || activeId === null) return;
    setSearch('');
    expand(activeKey);
    if (activeGroup && folded.has(activeGroup)) fold(activeGroup);
    setLocating(activeId);
  };
  const toggle = (key: string) => {
    const next = new Set(expanded);
    if (!next.delete(key)) next.add(key);
    setExpanded(next);
  };

  // Taken from the pages, so a page moved since its visit counts for its space now.
  const spaceOf = new Map(
    workspace.documents.map((document) => [document.id, workspace.keyOf(document)]),
  );
  const recentKeys = [...new Set(workspace.visits.flatMap((visit) => spaceOf.get(visit.id) ?? []))];

  return (
    <DocumentsRailFrame open={open} shown={shown} onOpenChange={onOpenChange}>
      <DocumentsWorkspaceRailHeader
        creatable={spaces.filter(({ access }) => viewerCan(access, 'documents', 'create'))}
        recent={recentKeys}
        onLocate={activeKey !== null && activeId !== null ? locate : undefined}
      />
      {spaces.length > 0 && <DocumentsRailSearch value={search} onChange={setSearch} />}
      <div className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-3 pt-1 pb-4">
        <DocumentsWorkspaceRailBody
          workspace={workspace}
          search={term}
          results={results.data}
          activeKey={activeKey}
          activeTeam={activeTeam}
          ownActive={ownActive}
          homeActive={
            activeKey === null && activeTeam === null && !ownActive && activePlace === null
          }
          places={
            <DocumentsRailPlaceLinks
              places={places.filter((place) => place.position === 'top')}
              activePlace={activePlace}
              hrefOf={placeHref}
            />
          }
          activeId={activeId}
          expanded={expanded}
          folded={folded}
          locating={locating}
          onToggle={toggle}
          onFold={fold}
          onLocated={() => setLocating(null)}
        />
      </div>
      <DocumentsRailFooter
        places={places.filter((place) => place.position === 'bottom')}
        activePlace={activePlace}
        hrefOf={placeHref}
      />
    </DocumentsRailFrame>
  );
}
