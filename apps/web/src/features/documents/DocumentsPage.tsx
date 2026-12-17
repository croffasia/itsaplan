'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePermissions } from '@/hooks/usePermissions';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useShellRoute } from '@/hooks/useShellRoute';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import DocumentsRail from './components/rail/DocumentsRail';
import DocumentsState from './components/DocumentsState';
import { DocumentSpaceProvider } from './context/documentSpace';
import { DocumentsRailProvider } from './context/documentsRail';
import { projectSpaceOf } from './utils/documentSpace';
import { useDocumentsQuery } from '@/services/documents.service';

// The Docs layout: the rail beside home, the archive or a page. It stays mounted while the
// user moves between them, so the tree keeps its scroll and state.
export default function DocumentsPage({ children }: { children: ReactNode }) {
  const t = useTranslations('documents');
  const { project } = useShell();
  const { can } = usePermissions();
  const workspaceId = useCurrentWorkspace()?.id;
  const spaceKey = useShellRoute().projectKey ?? '';
  const pathname = usePathname();
  // The segments after /docs: none on home, `archive`, `-/<place>`, or a page id.
  const segments = useSelectedLayoutSegments();
  const segment = segments[0] ?? null;
  const view = docsView(segment);
  const activePlace = view === 'place' ? (segments[1] ?? null) : null;
  const pageId = Number(segment);
  const activeId = view === 'page' && Number.isSafeInteger(pageId) ? pageId : null;
  const canRead = can('documents', 'read');
  const live = useDocumentsQuery(spaceKey, '', false, canRead);
  // The drawer belongs to the screen it was opened on, so moving to another screen closes it.
  const [railOpenedAt, setRailOpenedAt] = useState<string | null>(null);
  const railOpen = railOpenedAt === pathname;
  const setRailOpen = useCallback(
    (open: boolean) => setRailOpenedAt(open ? pathname : null),
    [pathname],
  );
  const rail = usePersistedOpen('docs-rail');
  useDocumentTitle(titlePath(project?.project.name, t('title')), 'section');
  useLiveRefresh({
    scope: project ? revScope.documents(project.project.id) : null,
    targets: [qk.documentLists(spaceKey)],
  });

  if (!project || workspaceId === undefined) {
    return (
      <div className="flex min-h-0 flex-1">
        <div className="w-68 shrink-0 bg-rail max-md:hidden" />
      </div>
    );
  }

  let content = children;
  if (!canRead) {
    content = <DocumentsState spaceKey={spaceKey} kind="noAccess" />;
  } else if (live.isLoadingError && (view === 'home' || view === 'archive')) {
    content = (
      <DocumentsState spaceKey={spaceKey} kind="failed" onRetry={() => void live.refetch()} />
    );
  }

  return (
    <DocumentSpaceProvider space={projectSpaceOf(project, workspaceId)}>
      <DocumentsRailProvider
        open={railOpen}
        setOpen={setRailOpen}
        shown={rail.open}
        toggleShown={rail.toggle}
      >
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <DocumentsRail
            spaceKey={spaceKey}
            view={view}
            activePlace={activePlace}
            activeId={activeId}
            canRead={canRead}
            open={railOpen}
            shown={rail.open}
            onOpenChange={setRailOpen}
          />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
            {content}
          </div>
        </div>
      </DocumentsRailProvider>
    </DocumentSpaceProvider>
  );
}

function docsView(segment: string | null): 'home' | 'archive' | 'place' | 'page' {
  if (segment === null) return 'home';
  if (segment === 'archive') return 'archive';
  if (segment === '-') return 'place';
  return 'page';
}
