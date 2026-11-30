'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { notFound, useRouter } from 'next/navigation';
import { useInitiativeOptionsQuery } from '@/services/initiatives.service';
import { useIssueBySeqQuery } from '@/services/issues.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useProjectsQuery } from '@/services/projects.service';
import { useAccountPreferences } from '@/services/preferences.service';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { IssueOpenMode } from '@/lib/api/endpoints/userPreferences';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useOverlays } from '@/hooks/useOverlays';
import { usePermissions } from '@/hooks/usePermissions';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useShellProject } from '@/hooks/useShellProject';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useShellTitle } from '@/hooks/useShellTitle';
import { useSidePanel, type SidePanelTab } from '@/hooks/useSidePanel';
import { useAllProjectsScope } from '@/hooks/useAllProjectsScope';
import { useAppBadge } from '@/hooks/useAppBadge';
import { useDesktopNotifications } from '@/hooks/useDesktopNotifications';
import { useProjectRouteSync } from '@/hooks/useProjectRouteSync';
import { allProjectsInboxPath, projectPath, issuePath } from '@/utils/paths';
import { byKey } from '@/utils/messageKey';
import { projectOfIssue } from '@/utils/mergedProjects';
import { defaultsFromFilters, type NewIssueDefaults } from '@/utils/project';
import { IssueRefsProvider } from '@/context/issueRefs';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { IssueOpenerCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import AgentsPanel from '@/components/layout/AgentsPanel';
import AppSidebar from '@/components/layout/AppSidebar';
import AppHeader from '@/components/layout/AppHeader';
import CommandLayer from '@/components/layout/CommandLayer';
import DesktopNotificationsPrompt from '@/components/layout/DesktopNotificationsPrompt';
import { OPEN_FILTER_MENU_EVENT } from '@/components/layout/FilterMenuButton';
import ShellBody from '@/components/layout/ShellBody';
import ShellHeaderTitle from '@/components/layout/ShellHeaderTitle';
import ShellOverlays from '@/components/layout/ShellOverlays';
import { useTranslations } from 'next-intl';
import { ShellNotice } from '@/cloud';

// The layout for /:team/:projectKey and its children (the work items view and the
// settings pages). It owns the project data, the view editor and the
// project-level overlays, renders the sidebar + header chrome, and passes the
// project state to the active child through React context (see lib/shellContext).
// It is also the layout of All projects (/:team/all, and the paths of the scopes an
// edition adds): there it works in the project of the item the page opened, and the
// chrome that belongs to one project (the agents panel, new issue, settings) stays off.
// A `scoped` layout serves only All projects, so a route no scope kind claims is 404.
export default function Shell({
  children,
  defaultSidebarOpen = true,
  scoped = false,
}: {
  children: ReactNode;
  defaultSidebarOpen?: boolean;
  scoped?: boolean;
}) {
  const t = useTranslations('nav');
  const router = useRouter();
  const route = useShellRoute();
  const { scope, routeIssueSeq } = route;
  if (scoped && !scope) notFound();
  const routeProjectKey = route.projectKey;
  const [focusedProjectKey, setFocusedProjectKey] = useState<string | null>(null);
  const projectKey = scope ? focusedProjectKey : routeProjectKey;
  const listed = useProjectsQuery();
  const scopeCover = useAllProjectsScope(scope, listed.data ?? [], listed.data != null);
  const scopeTitle = scopeCover.kind
    ? scopeCover.kind.title(scopeCover.name, byKey(t))
    : t('allProjects');
  // The work items of All projects: every project of the scope on one board.
  const board =
    scope && route.onBoard && scopeCover.loaded
      ? {
          key: scope.path,
          name: scopeTitle,
          fields: scopeCover.kind?.boardFields ?? [],
          projects: scopeCover.projects,
        }
      : null;

  const {
    projects,
    projectsLoaded,
    project,
    filteredProject,
    views,
    viewsFailed,
    editor,
    customFields,
    canCreateIssue,
    errorMsg,
    forbidden,
    boardEmpty,
  } = useShellProject(projectKey, route.activeViewId, board);
  useAppBadge();
  useDesktopNotifications();
  const scopeProjectCount = boardEmpty ? 0 : scopeCover.projects.length;
  const projectName = scope ? scopeTitle : (project?.project.name ?? t('project'));
  // A failed read keeps the last data, so a project that became unreadable is named
  // generically.
  const unreadable = !scope && (forbidden || !!errorMsg);
  useShellTitle(
    route,
    unreadable ? t('project') : projectName,
    scope || unreadable || viewsFailed ? [] : views,
    scope ? null : project,
  );
  const teamId = project?.project.teamId;
  const issueRefs = useMemo(
    () => projects.filter((item) => item.teamId === teamId).map((item) => item.ref),
    [projects, teamId],
  );

  const initiativeOptions = useInitiativeOptionsQuery(routeProjectKey).data ?? [];
  const { issueOpenMode, showChatByDefault } = useAccountPreferences();
  const overlays = useOverlays();
  const sidePanel = useSidePanel(routeProjectKey, showChatByDefault);
  // The agent a page asked to chat with, held until the panel has started that chat.
  const [chatAgentId, setChatAgentId] = useState<number | null>(null);
  // The Shell renders the context provider, so its own permission check reads the
  // project it loaded rather than the context.
  const { can } = usePermissions(project);
  const hasAgents = !!routeProjectKey && can('ai_agents', 'read');
  const panelOpen = hasAgents && sidePanel.open;
  // The run the panel shows, of the project it was opened in.
  const [openRun, setOpenRun] = useState<{ projectKey: string; runId: number } | null>(null);
  const openRunId = openRun?.projectKey === routeProjectKey ? openRun.runId : null;
  const setOpenRunId = (runId: number | null) =>
    setOpenRun(routeProjectKey && runId != null ? { projectKey: routeProjectKey, runId } : null);

  // A panel that is put away comes back on the list of its runs.
  const closePanel = () => {
    setOpenRun(null);
    sidePanel.close();
  };
  const togglePanel = (tab: SidePanelTab) =>
    panelOpen && sidePanel.tab === tab ? closePanel() : sidePanel.show(tab);
  const canCreateInitiative =
    !scope && !!project?.project.initiativesEnabled && can('initiatives', 'create');
  const issueQuery = useIssueBySeqQuery(routeProjectKey, routeIssueSeq);
  // A project is created in a team by its owner or manager: the current project's team
  // when the user ranks so there, otherwise the first team they do.
  const managedTeams = (useTeamsQuery().data ?? []).filter((one) => one.role !== 'member');
  const newProjectTeamId = (managedTeams.find((one) => one.id === teamId) ?? managedTeams[0])?.id;
  const openNewProject = newProjectTeamId != null ? () => overlays.setShowNewProject(true) : null;

  useProjectRouteSync({
    projects,
    projectsLoaded,
    projectKey: routeProjectKey,
    inAllProjects: !!scope,
  });

  // The settings sections the member may open; the hotkey lands on the first of
  // them, the same entry the sidebar links to.
  const { firstHref: firstSettingsHref } = useSettingsNavGroups(
    routeProjectKey,
    scope ? null : project,
  );

  // Only the work items routes: a cycle or an initiative board carries its own
  // filters and merges them itself.
  const filterDefaults = route.onBoard
    ? defaultsFromFilters(editor.effectiveFilters, {
        cycles: project?.plannedCycles ?? [],
        initiatives: initiativeOptions,
      })
    : {};
  const addIssue = (defaults: NewIssueDefaults, onCreated?: (created: Issue) => void) =>
    overlays.setNewIssue({ defaults: { ...filterDefaults, ...defaults }, onCreated });

  const openNewIssue = () => addIssue({});

  // The issue the palette builds its issue commands for: the open detail panel
  // takes precedence over the issue page behind it.
  const currentIssueId = overlays.openIssueId ?? issueQuery.data?.id ?? null;
  // The command menu acts on the open issue in that issue's own project.
  const currentIssue = project?.issues.find((i) => i.id === currentIssueId);
  const commandProject =
    project && currentIssue ? projectOfIssue(project, currentIssue.projectId) : project;
  // After deleting or archiving from the palette: close the panel, or leave the
  // issue page it was run from.
  const onIssueDeleted = () => {
    if (overlays.openIssueId != null) overlays.setOpenIssueId(null);
    else if (projectKey && routeIssueSeq != null) router.push(projectPath(projectKey));
  };

  // The work items of All projects act like a project's: a new issue asks for its
  // project there.
  const onWorkItems = !!project && (!scope || !!project.merged);
  useKeyboardShortcuts({
    hasProject: onWorkItems,
    onBoard: route.onBoard,
    hasAgents,
    overlayOpen: overlays.anyOpen,
    onToggleCommand: () => overlays.setShowCommand((v) => !v),
    onChangeView: editor.changeView,
    onNewIssue: () => onWorkItems && canCreateIssue && openNewIssue(),
    onNewInitiative: () => canCreateInitiative && overlays.setShowNewInitiative(true),
    onNewProject: () => openNewProject?.(),
    onSettings: () => firstSettingsHref && router.push(firstSettingsHref),
    onToggleChat: () => togglePanel('chat'),
    onToggleRuns: () => togglePanel('runs'),
    onOpenFilter: () => window.dispatchEvent(new Event(OPEN_FILTER_MENU_EVENT)),
  });

  // Every view opens an issue through this one callback, so the user's choice
  // between the side panel and a full page is applied here rather than at each call
  // site. `mode` overrides that choice for a call site that means one of them (the
  // context menu's Preview / Go to issue). The views pass the internal issue id
  // while the URL addresses an issue by its project-scoped number, so the page route
  // resolves the number first and falls back to the panel when the issue is not on
  // the loaded board.
  // A stable callback: the views memoize their cards, and opening or closing the
  // panel renders the Shell again.
  const { setOpenIssueId } = overlays;
  const openIssue = useCallback(
    (id: number, mode: IssueOpenMode = issueOpenMode) => {
      const issue = project?.issues.find((i) => i.id === id);
      if (mode === 'page' && project && issue) {
        router.push(
          issuePath(projectOfIssue(project, issue.projectId).project.ref, issue.sequenceNumber),
        );
        return;
      }
      // The issue the panel already shows closes it, so the card that opened the
      // panel is the one that puts it away.
      setOpenIssueId((current) => (current === id ? null : id));
    },
    [issueOpenMode, project, router, setOpenIssueId],
  );

  const context: ShellContext = {
    project,
    scope,
    scopeProjects: scopeCover.projects,
    focusProject: setFocusedProjectKey,
    filteredProject,
    views,
    editor,
    customFields,
    onOpenIssue: openIssue,
    onAddIssue: addIssue,
    newIssueDefaults: filterDefaults,
    onChatWithAgent: (agentId: number) => {
      setChatAgentId(agentId);
      sidePanel.show('chat');
    },
    onOpenRuns: (runId: number | null) => {
      setOpenRunId(runId);
      sidePanel.show('runs');
    },
  };

  return (
    <ShellCtx.Provider value={context}>
      <IssueOpenerCtx.Provider value={openIssue}>
        <SidebarProvider defaultOpen={defaultSidebarOpen} className="h-svh overflow-hidden">
          <AppSidebar
            projects={projects}
            currentProjectKey={routeProjectKey}
            allProjects={scope}
            allProjectsName={scopeCover.name}
            onSelectProject={(key) => router.push(projectPath(key))}
            onOpenAllProjects={(next) => router.push(allProjectsInboxPath(next))}
          />
          <SidebarInset className="min-w-0">
            <AppHeader
              title={
                <ShellHeaderTitle
                  route={route}
                  projectName={projectName}
                  issueIdentifier={issueQuery.data?.identifier ?? null}
                  issueId={issueQuery.data?.id ?? null}
                  issueAncestors={issueQuery.data?.ancestors ?? []}
                />
              }
              hasProject={onWorkItems}
              hasAgents={hasAgents}
              onOpenCommand={() => overlays.setShowCommand(true)}
              onNewIssue={openNewIssue}
              panelOpen={panelOpen}
              onTogglePanel={() => togglePanel(sidePanel.tab)}
            />
            <ShellNotice />
            <DesktopNotificationsPrompt />

            {errorMsg && (scope || !forbidden) && (
              <div className="border-b border-destructive/50 bg-destructive/10 px-4 py-2 text-sm text-destructive">
                {errorMsg}
              </div>
            )}

            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <ShellBody
                  forbidden={!scope && forbidden}
                  hasProject={
                    scope && !board
                      ? scopeCover.loaded && scopeCover.projects.length > 0
                      : !!project
                  }
                  hasError={!scope && !!errorMsg}
                  projectsLoaded={scope ? scopeCover.loaded : projectsLoaded}
                  projectCount={scope ? scopeProjectCount : projects.length}
                >
                  <IssueRefsProvider refs={issueRefs}>{children}</IssueRefsProvider>
                </ShellBody>
              </div>

              {hasAgents && routeProjectKey && project && (
                <AgentsPanel
                  project={project}
                  projectKey={routeProjectKey}
                  panel={sidePanel}
                  onClose={closePanel}
                  newChatAgentId={chatAgentId}
                  onNewChatHandled={() => setChatAgentId(null)}
                  runId={openRunId}
                  onOpenRun={setOpenRunId}
                />
              )}
            </div>
          </SidebarInset>

          <IssueProjectProvider project={commandProject}>
            <CommandLayer
              open={overlays.showCommand}
              onOpenChange={overlays.setShowCommand}
              projects={projects}
              currentProjectKey={routeProjectKey}
              onBoard={route.onBoard}
              view={editor.view}
              currentIssueId={currentIssueId}
              onViewChange={editor.changeView}
              onNewIssue={openNewIssue}
              // Handled by the kanban board's selection provider (mounted only on the
              // board); the constant matches BOARD_SELECT_ALL_EVENT in useSelection.
              onSelectAll={() => window.dispatchEvent(new Event('board:select-all'))}
              onNewInitiative={() => overlays.setShowNewInitiative(true)}
              onNewProject={openNewProject}
              onSelectProject={(key) => router.push(projectPath(key))}
              onOpenIssue={(seq) => routeProjectKey && router.push(issuePath(routeProjectKey, seq))}
              onIssueDeleted={onIssueDeleted}
              onToggleChat={() => togglePanel('chat')}
              onToggleRuns={() => togglePanel('runs')}
            />
          </IssueProjectProvider>

          <IssueRefsProvider refs={issueRefs}>
            <ShellOverlays
              project={project}
              projectKey={projectKey}
              newProjectTeamId={newProjectTeamId}
              overlays={overlays}
            />
          </IssueRefsProvider>
        </SidebarProvider>
      </IssueOpenerCtx.Provider>
    </ShellCtx.Provider>
  );
}
