'use client';

import { useState } from 'react';
import { useDocumentPlaces } from '@/cloud';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPlacePath } from '@/utils/paths';
import { viewerCan } from '@/utils/permissions';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import { useDocumentsSearch } from '../../hooks/useDocumentsSearch';
import { useProjectsDocumentsSearchQuery } from '../../services/documents.service';
import DocumentsRailFooter from '../rail/DocumentsRailFooter';
import DocumentsRailFrame from '../rail/DocumentsRailFrame';
import DocumentsRailPlaceLinks from '../rail/DocumentsRailPlaceLinks';
import DocumentsRailSearch from '../rail/DocumentsRailSearch';
import DocumentsWorkspaceRailBody from './DocumentsWorkspaceRailBody';
import DocumentsWorkspaceRailHeader from './DocumentsWorkspaceRailHeader';

// The rail of the workspace's Docs. The project of the open page opens with it.
export default function DocumentsWorkspaceRail({
  workspace,
  activeRef,
  activeTeam,
  activePlace,
  activeId,
  open,
  shown,
  onOpenChange,
}: {
  workspace: ReturnType<typeof useDocumentsOfWorkspace>;
  activeRef: string | null;
  activeTeam: string | null;
  activePlace: string | null;
  activeId: number | null;
  open: boolean;
  shown: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { projects } = workspace;
  const ws = useWorkspaceSlug();
  const { places } = useDocumentPlaces({ kind: 'workspace' });
  const placeHref = (slug: string) => homeDocumentsPlacePath(ws, slug);
  const [search, setSearch] = useDocumentsSearch('');
  const term = useDebouncedValue(search.trim(), 250);
  const results = useProjectsDocumentsSearchQuery(
    projects.map(({ project }) => project.id),
    term,
  );
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(activeRef ? [activeRef] : []),
  );
  const expand = (ref: string) => {
    if (!expanded.has(ref)) setExpanded(new Set([...expanded, ref]));
  };
  const [revealed, setRevealed] = useState(activeRef);
  if (activeRef !== revealed) {
    setRevealed(activeRef);
    if (activeRef) expand(activeRef);
  }
  // The open page to scroll to, once its project and branches are expanded.
  const [locating, setLocating] = useState<number | null>(null);
  const locate = () => {
    if (activeRef === null || activeId === null) return;
    setSearch('');
    expand(activeRef);
    setLocating(activeId);
  };
  const toggle = (ref: string) => {
    const next = new Set(expanded);
    if (!next.delete(ref)) next.add(ref);
    setExpanded(next);
  };

  // Taken from the pages, so a page moved since its visit counts for its project now.
  const projectOf = new Map(
    workspace.documents.map((document) => [document.id, document.projectId]),
  );
  const recentProjectIds = [
    ...new Set(workspace.visits.flatMap((visit) => projectOf.get(visit.id) ?? [])),
  ];

  return (
    <DocumentsRailFrame open={open} shown={shown} onOpenChange={onOpenChange}>
      <DocumentsWorkspaceRailHeader
        creatable={projects
          .filter(({ access }) => viewerCan(access, 'documents', 'create'))
          .map(({ project }) => project)}
        recent={recentProjectIds}
        onLocate={activeRef !== null && activeId !== null ? locate : undefined}
      />
      {projects.length > 0 && <DocumentsRailSearch value={search} onChange={setSearch} />}
      <div className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-3 pt-1 pb-4">
        <DocumentsWorkspaceRailBody
          workspace={workspace}
          search={term}
          results={results.data}
          activeRef={activeRef}
          activeTeam={activeTeam}
          homeActive={activeRef === null && activeTeam === null && activePlace === null}
          places={
            <DocumentsRailPlaceLinks
              places={places.filter((place) => place.position === 'top')}
              activePlace={activePlace}
              hrefOf={placeHref}
            />
          }
          activeId={activeId}
          expanded={expanded}
          locating={locating}
          onToggle={toggle}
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
