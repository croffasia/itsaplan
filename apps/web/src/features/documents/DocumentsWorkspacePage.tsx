'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useRenamedTeamRedirect } from '@/hooks/useRenamedTeamRedirect';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPath, homeWorkspaceDocumentsPath } from '@/utils/paths';
import DocumentLoadingState from './components/DocumentLoadingState';
import DocumentsWorkspaceLiveRefresh from './components/workspace/DocumentsWorkspaceLiveRefresh';
import DocumentsWorkspaceRail from './components/workspace/DocumentsWorkspaceRail';
import { HomeDocumentsProvider } from './context/documentLinks';
import { DocumentSpaceProvider } from './context/documentSpace';
import { DocumentsRailProvider } from './context/documentsRail';
import {
  useDocumentsOfWorkspace,
  type WorkspaceDocumentsSpace,
} from './hooks/useDocumentsOfWorkspace';
import { useDocumentsSpaceOf } from './hooks/useDocumentsSpaceOf';

type Params = { projectRef?: string; teamRef?: string; documentId?: string; place?: string };

// The Docs of the workspace, its teams and its projects, under its Home: the rail beside Docs
// home or a page. A project's screen needs its project, so the Shell loads it while it is open.
export default function DocumentsWorkspacePage({ children }: { children: ReactNode }) {
  const t = useTranslations('documents');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const pathname = usePathname();
  const { focusProject } = useShell();
  const params = useParams<Params>();
  const documentId = Number(params.documentId) || null;
  const teamRef = params.teamRef ? decodeURIComponent(params.teamRef) : null;
  const workspace = useDocumentsOfWorkspace();
  const moving = useRenamedTeamRedirect(
    teamRef ?? (params.projectRef ? decodeURIComponent(params.projectRef) : null),
  );
  const routed = params.projectRef !== undefined || documentId !== null;
  const active = routed ? (workspace.spaces.find(routeMatch(params, teamRef)) ?? null) : null;
  const unknown = routed && !moving && !workspace.loading && !workspace.failed && !active;
  const { space, ready } = useDocumentsSpaceOf(active?.key ?? null);
  // The drawer belongs to the screen it was opened on, so moving to another screen closes it.
  const [railOpenedAt, setRailOpenedAt] = useState<string | null>(null);
  const railOpen = railOpenedAt === pathname;
  const setRailOpen = useCallback(
    (open: boolean) => setRailOpenedAt(open ? pathname : null),
    [pathname],
  );
  const rail = usePersistedOpen('docs-rail');
  useDocumentTitle(t('title'), 'section');

  const focused = active?.kind === 'project' ? active.key : null;
  useEffect(() => {
    focusProject(focused);
  }, [focusProject, focused]);
  useEffect(() => () => focusProject(null), [focusProject]);
  useEffect(() => {
    if (unknown) router.replace(homeDocumentsPath(ws));
  }, [unknown, router, ws]);

  return (
    <HomeDocumentsProvider spaces={workspace.spaces}>
      <DocumentSpaceProvider space={space}>
        <DocumentsRailProvider
          open={railOpen}
          setOpen={setRailOpen}
          shown={rail.open}
          toggleShown={rail.toggle}
        >
          {workspace.spaces.map((one) => (
            <DocumentsWorkspaceLiveRefresh key={one.key} space={one} />
          ))}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <DocumentsWorkspaceRail
              workspace={workspace}
              activeKey={active?.key ?? null}
              activeTeam={documentId === null ? teamRef : null}
              ownActive={pathname === homeWorkspaceDocumentsPath(ws)}
              activePlace={params.place ?? null}
              activeId={documentId}
              open={railOpen}
              shown={rail.open}
              onOpenChange={setRailOpen}
            />
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
              {!routed || (active && ready) ? children : <DocumentLoadingState />}
            </div>
          </div>
        </DocumentsRailProvider>
      </DocumentSpaceProvider>
    </HomeDocumentsProvider>
  );
}

// The space a screen's address names: a project by its ref, a team's own pages by the team's slug
// or id, and the workspace's own pages by neither. A link made before the teams loaded carries the
// id.
function routeMatch(params: Params, teamRef: string | null) {
  return (space: WorkspaceDocumentsSpace) => {
    if (params.projectRef !== undefined) {
      return space.kind === 'project' && space.key === decodeURIComponent(params.projectRef);
    }
    if (teamRef !== null) {
      return (
        space.kind === 'team' && (space.teamRef === teamRef || String(space.teamId) === teamRef)
      );
    }
    return space.kind === 'workspace';
  };
}
