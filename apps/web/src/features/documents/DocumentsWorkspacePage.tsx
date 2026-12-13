'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPath } from '@/utils/paths';
import DocumentLoadingState from './components/DocumentLoadingState';
import DocumentsWorkspaceLiveRefresh from './components/workspace/DocumentsWorkspaceLiveRefresh';
import DocumentsWorkspaceRail from './components/workspace/DocumentsWorkspaceRail';
import { HomeDocumentsProvider } from './context/documentLinks';
import { DocumentsRailProvider } from './context/documentsRail';
import { useDocumentsOfWorkspace } from './hooks/useDocumentsOfWorkspace';
import { useDocumentsProjectKey } from './hooks/useDocumentsProjectKey';

// The Docs of every project of the workspace, under its Home: the rail beside Docs home or a
// page. A page needs its project, so the Shell loads the page's project while it is open.
export default function DocumentsWorkspacePage({ children }: { children: ReactNode }) {
  const t = useTranslations('documents');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const pathname = usePathname();
  const { project, focusProject } = useShell();
  const projectKey = useDocumentsProjectKey() || null;
  const params = useParams<{ documentId?: string; teamRef?: string; place?: string }>();
  const documentId = Number(params.documentId) || null;
  const teamRef = params.teamRef ? decodeURIComponent(params.teamRef) : null;
  const workspace = useDocumentsOfWorkspace();
  const known = workspace.projects.some((one) => one.project.ref === projectKey);
  const unknown = projectKey !== null && !workspace.loading && !workspace.failed && !known;
  // The drawer belongs to the screen it was opened on, so moving to another screen closes it.
  const [railOpenedAt, setRailOpenedAt] = useState<string | null>(null);
  const railOpen = railOpenedAt === pathname;
  const setRailOpen = useCallback(
    (open: boolean) => setRailOpenedAt(open ? pathname : null),
    [pathname],
  );
  const rail = usePersistedOpen('docs-rail');
  useDocumentTitle(t('title'), 'section');

  useEffect(() => {
    focusProject(known ? projectKey : null);
  }, [focusProject, known, projectKey]);
  useEffect(() => () => focusProject(null), [focusProject]);
  useEffect(() => {
    if (unknown) router.replace(homeDocumentsPath(ws));
  }, [unknown, router, ws]);

  const ready = projectKey === null || project?.project.ref === projectKey;
  return (
    <HomeDocumentsProvider projects={workspace.projects}>
      <DocumentsRailProvider
        open={railOpen}
        setOpen={setRailOpen}
        shown={rail.open}
        toggleShown={rail.toggle}
      >
        {workspace.projects.map(({ project: one }) => (
          <DocumentsWorkspaceLiveRefresh key={one.id} project={one} />
        ))}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <DocumentsWorkspaceRail
            workspace={workspace}
            activeRef={projectKey}
            activeTeam={teamRef}
            activePlace={params.place ?? null}
            activeId={documentId}
            open={railOpen}
            shown={rail.open}
            onOpenChange={setRailOpen}
          />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
            {ready ? children : <DocumentLoadingState />}
          </div>
        </div>
      </DocumentsRailProvider>
    </HomeDocumentsProvider>
  );
}
