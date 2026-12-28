'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { useInitiativeOptionsQuery } from '@/services/initiatives.service';
import { useIssueBySeqQuery, useIssueQuery } from '@/services/issues.service';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useAgentAccessQuery } from '@/services/aiAgents.service';
import { useAccountPreferences } from '@/services/preferences.service';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useOverlays } from '@/hooks/useOverlays';
import { usePermissions } from '@/hooks/usePermissions';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useStableCallback } from '@/hooks/useStableCallback';
import { useShellProject } from '@/hooks/useShellProject';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useHeaderSlot } from '@/hooks/useHeaderSlot';
import { useShellTitle } from '@/hooks/useShellTitle';
import { HOME_PANEL, useSidePanel, type SidePanelTab } from '@/hooks/useSidePanel';
import { useAppBadge } from '@/hooks/useAppBadge';
import { useDesktopNotifications } from '@/hooks/useDesktopNotifications';
import { useProjectRouteSync } from '@/hooks/useProjectRouteSync';
import { useRememberReturnPath } from '@/hooks/useRememberReturnPath';
import { projectPath, issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { defaultsFromFilters, type NewIssueDefaults } from '@/utils/project';
import { projectOfIssue } from '@/utils/mergedProjects';
import type { ViewIssueOpenMode } from '@/utils/viewSettings';
import { ClosedWorkItemsCtx } from '@/context/closedWorkItems';
import { IssueRefsProvider } from '@/context/issueRefs';
import { IssueOrderCtx } from '@/context/issueOrderContext';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { projectPlace } from '@/utils/dialogPlace';
import {
  IssueOpenerCtx,
  type AgentEditorTarget,
  type ChatRequest,
  type ShellContext,
} from '@/context/shellContext';
import ShellProvider from '@/context/ShellProvider';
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

// Folded, the sidebar keeps the rail of spaces and the panel's icons beside it. The width with
// the panel open is the panel's, set by AppSidebar.
const SIDEBAR_WIDTHS = {
  '--sidebar-rail-width': '3.5rem',
  '--sidebar-width-icon': 'calc(var(--sidebar-rail-width) + 3rem)',
} as CSSProperties;

// The layout for /:workspace/:team/:projectKey and its children (the work items view and
// the settings pages), and for the workspace's home pages, which have no project. It owns
// the project data, the view editor and the project-level overlays, renders the sidebar +
// header chrome, and passes the project state to the active child through React context
// (see context/shellContext). On a home page the project is the one a page focuses: the inbox
// of the workspace's projects opens a notification in it. The chrome that belongs to the
// routed project (its agents panel, new issue, settings, the stored last project) stays off
// there.
// `agentSheet` is the team's agent editor, which the workspace's routes give: the shared
// layer does not import a feature.
export default function Shell({
  children,
  defaultSidebarOpen = true,
  agentSheet,
}: {
  children: ReactNode;
  defaultSidebarOpen?: boolean;
  agentSheet?: (target: AgentEditorTarget, onClose: () => void) => ReactNode;
}) {
  const t = useTranslations('nav');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const route = useShellRoute();
  const { projectKey: routeProjectKey, routeIssueSeq } = route;
  const [focusedProjectKey, setFocusedProjectKey] = useState<string | null>(null);
  const header = useHeaderSlot();
  const overlays = useOverlays();
  const { setOpenIssueId } = overlays;
  // The project the opener of the panel's issue named: a home list's, or the project of the
  // issue the panel opened it from. Either is known before the issue loads.
  const [namedIssue, setNamedIssue] = useState<{ issueId: number; projectRef: string } | null>(
    null,
  );
  const namedProjectKey =
    namedIssue?.issueId === overlays.openIssueId ? namedIssue.projectRef : null;
  // On a home list the project is the panel issue's: the named one, else, for an issue the
  // address opens (a reload, a shared link, the browser's back), the issue's own once it loads.
  // A board, a dashboard, an initiative and a cycle under Home hold their own projects, and a
  // page that focuses a project keeps it.
  const followsIssue =
    route.home &&
    route.boardId == null &&
    route.homeDashboardId == null &&
    route.routeInitiativeId == null &&
    route.routeCycleId == null &&
    !focusedProjectKey;
  const addressIssue = useIssueQuery(
    followsIssue && !namedProjectKey ? overlays.openIssueId : null,
  ).data;
  const projectList = useProjectsQuery().data;
  // The project list spans every workspace; an issue of another one does not open here.
  const addressProject = projectList?.find(
    (p) => p.id === addressIssue?.projectId && p.workspaceSlug === ws,
  );
  const projectKey = route.home
    ? (focusedProjectKey ?? namedProjectKey ?? addressProject?.ref ?? null)
    : routeProjectKey;
  const otherWorkspaceIssue = !!addressIssue && !!projectList && !addressProject;
  useEffect(() => {
    if (otherWorkspaceIssue) setOpenIssueId(null, { replace: true });
  }, [otherWorkspaceIssue, setOpenIssueId]);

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
    locked,
    projectAnswered,
    noProjects,
  } = useShellProject(projectKey, route.activeViewId, {
    boardId: route.boardId,
    initiativeId: route.home ? route.routeInitiativeId : null,
    cycleId: route.home ? route.routeCycleId : null,
    dashboardId: route.homeDashboardId,
  });
  const routedProject = route.home ? null : project;
  useAppBadge();
  useDesktopNotifications();
  useRememberReturnPath();
  const projectName = project?.project.name ?? t('project');
  // A failed read keeps the last data, so a project that became unreadable is named
  // generically.
  const unreadable = forbidden || !!errorMsg;
  useShellTitle(
    route,
    unreadable ? t('project') : projectName,
    unreadable || viewsFailed ? [] : views,
    routedProject,
  );
  const teamId = project?.project.teamId;
  const issueRefs = useMemo(
    () =>
      projects
        .filter((item) => item.teamId === teamId && item.canReadWorkItems)
        .map((item) => item.ref),
    [projects, teamId],
  );
  const closedWorkItems = useMemo(
    () => projects.filter((item) => !item.canReadWorkItems).map((item) => item.ref),
    [projects],
  );

  const initiativeOptions = useInitiativeOptionsQuery(routeProjectKey).data;
  const { issueOpenMode, showChatByDefault } = useAccountPreferences();
  const panelKey = routeProjectKey ?? (route.home ? HOME_PANEL : null);
  // The home page opens its chat from the ask box, so the preference does not open it there.
  const sidePanel = useSidePanel(panelKey, showChatByDefault && !route.home);
  // The chat a page asked for, held until the panel has started it.
  const [chatRequest, setChatRequest] = useState<ChatRequest | null>(null);
  // The Shell renders the context provider, so its own permission check reads the
  // project it loaded rather than the context. The home page has agents for whoever may chat
  // with one in some project.
  const { can } = usePermissions(routedProject);
  const agentAccess = useAgentAccessQuery(route.home).data;
  // A locked workspace shows only that it is locked, on its project pages and under its Home.
  const workspaceLocked = !!useCurrentWorkspace()?.locked;
  const hasAgents =
    !workspaceLocked &&
    (route.home ? !!agentAccess?.chat : !!routeProjectKey && can('ai_agents', 'read'));
  const panelOpen = hasAgents && sidePanel.open;
  const [agentEditor, setAgentEditor] = useState<AgentEditorTarget | null>(null);
  // The run the panel shows, of the panel it was opened on.
  const [openRun, setOpenRun] = useState<{ panelKey: string; runId: number } | null>(null);
  const openRunId = openRun?.panelKey === panelKey ? openRun.runId : null;
  const setOpenRunId = (runId: number | null) =>
    setOpenRun(panelKey && runId != null ? { panelKey, runId } : null);

  // A panel that is put away comes back on the list of its runs.
  const closePanel = () => {
    setOpenRun(null);
    sidePanel.close();
  };
  const togglePanel = (tab: SidePanelTab) =>
    panelOpen && sidePanel.tab === tab ? closePanel() : sidePanel.show(tab);
  const canCreateInitiative =
    !!routedProject?.project.initiativesEnabled && can('initiatives', 'create');
  const issueQuery = useIssueBySeqQuery(routeProjectKey, routeIssueSeq);
  // A project is created in a team by its owner or manager: the current project's team
  // when the user ranks so there, otherwise the first team they do.
  const managedTeams = (useTeamsQuery().data ?? []).filter((one) => one.role !== 'member');
  const newProjectTeamId = (managedTeams.find((one) => one.id === teamId) ?? managedTeams[0])?.id;
  const openNewProject = newProjectTeamId != null ? () => overlays.setShowNewProject(true) : null;

  useProjectRouteSync({
    home: route.home,
    projects,
    projectsLoaded,
    projectKey: routeProjectKey,
    routedAnswered: projectAnswered,
    routedLocked: locked,
  });

  // The settings sections the member may open; the hotkey lands on the first of
  // them, the same entry the sidebar links to.
  const { firstHref: firstSettingsHref } = useSettingsNavGroups(routeProjectKey, routedProject);

  // Only the work items routes: a cycle or an initiative board carries its own
  // filters and merges them itself.
  const onBoard = route.onBoard && (route.home || can('work_items', 'read'));
  const { effectiveFilters } = editor;
  const plannedCycles = project?.plannedCycles;
  const filterDefaults = useMemo<NewIssueDefaults>(
    () =>
      onBoard
        ? defaultsFromFilters(effectiveFilters, {
            cycles: plannedCycles ?? [],
            initiatives: initiativeOptions ?? [],
          })
        : {},
    [onBoard, effectiveFilters, plannedCycles, initiativeOptions],
  );
  const addIssue = useStableCallback(
    (defaults: NewIssueDefaults, onCreated?: (created: Issue) => void) =>
      overlays.setNewIssue({ defaults: { ...filterDefaults, ...defaults }, onCreated }),
  );

  const openNewIssue = () => addIssue({});

  // A project of another workspace opens under that workspace.
  const openProject = (ref: string) => {
    const target = projects.find((p) => p.ref === ref);
    router.push(projectPath(target?.workspaceSlug ?? ws, ref));
  };

  // The issue the palette builds its issue commands for: the open detail panel
  // takes precedence over the issue page behind it.
  const currentIssueId = overlays.openIssueId ?? issueQuery.data?.id ?? null;
  // After deleting or archiving from the palette: close the panel, or leave the
  // issue page it was run from.
  const onIssueDeleted = () => {
    if (overlays.openIssueId != null) overlays.setOpenIssueId(null);
    else if (routeProjectKey && routeIssueSeq != null)
      router.push(projectPath(ws, routeProjectKey));
  };

  useKeyboardShortcuts({
    hasProject: !!routedProject,
    onBoard,
    hasAgents,
    overlayOpen: overlays.anyOpen || agentEditor != null,
    onToggleCommand: () => overlays.setShowCommand((v) => !v),
    onChangeView: editor.changeView,
    onNewIssue: () => !!routedProject && canCreateIssue && openNewIssue(),
    onNewInitiative: () => canCreateInitiative && overlays.setShowNewInitiative(true),
    onNewProject: () => openNewProject?.(),
    onSettings: () => firstSettingsHref && router.push(firstSettingsHref),
    onToggleChat: () => togglePanel('chat'),
    onToggleRuns: () => togglePanel('runs'),
    onOpenFilter: () => window.dispatchEvent(new Event(OPEN_FILTER_MENU_EVENT)),
  });

  // The order the shown layout lists its issues in, for the side panel's next and previous.
  const issueOrder = useRef<readonly number[]>([]);
  const publishIssueOrder = useCallback((ids: readonly number[]) => {
    issueOrder.current = ids;
  }, []);

  // Every view opens an issue through this one callback, so the account's choice between the
  // side panel and a full page is applied here rather than at each call site. `requested`
  // overrides that choice: the view's own display setting, or a call site that means one of
  // them (the context menu's Preview / Go to issue). The views pass the internal issue id while
  // the URL addresses an issue by its project-scoped number, so the page route resolves the
  // number first and falls back to the panel when the issue is not on the loaded board.
  const openIssue = useStableCallback((id: number, requested: ViewIssueOpenMode = 'account') => {
    const mode = requested === 'account' ? issueOpenMode : requested;
    // On a board the page is the issue's own project's.
    const issue = project?.issues.find((i) => i.id === id);
    const ref =
      project?.merged && issue ? projectOfIssue(project, issue.projectId).project.ref : projectKey;
    if (mode === 'page' && ref && issue) {
      router.push(issuePath(ws, ref, issue.sequenceNumber));
      return;
    }
    // The issue the panel already shows closes it, so the card that opened the
    // panel is the one that puts it away.
    setOpenIssueId((current) => (current === id ? null : id), { dialog: mode === 'dialog' });
  });

  const context: ShellContext = {
    project,
    filteredProject,
    views,
    editor,
    customFields,
    onOpenIssue: openIssue,
    onAddIssue: addIssue,
    home: route.home,
    newIssueDefaults: filterDefaults,
    noProjects,
    onChatWithAgent: (agentId, open) => {
      setChatRequest({ agentId, prompt: open?.prompt ?? null });
      sidePanel.show('chat');
      if (open?.fullscreen && !sidePanel.fullscreen) sidePanel.toggleFullscreen();
    },
    agentsPanelOpen: panelOpen,
    onCreateAgent: agentSheet ? (teamId) => setAgentEditor({ teamId, agentId: null }) : null,
    onEditAgent: agentSheet ? (teamId, agentId) => setAgentEditor({ teamId, agentId }) : null,
    onOpenRuns: (runId: number | null) => {
      setOpenRunId(runId);
      sidePanel.show('runs');
    },
    focusProject: setFocusedProjectKey,
    onOpenHomeIssue: (projectRef, issueId) => {
      setNamedIssue({ issueId, projectRef });
      openIssue(issueId, 'panel');
    },
    header: { slot: header.slot, claim: header.claim },
  };

  return (
    <ShellProvider value={context}>
      <ClosedWorkItemsCtx.Provider value={closedWorkItems}>
        <IssueOpenerCtx.Provider value={openIssue}>
          <SidebarProvider
            defaultOpen={defaultSidebarOpen}
            className="h-svh overflow-hidden"
            style={SIDEBAR_WIDTHS}
          >
            <AppSidebar home={route.home} projects={projects} currentProjectKey={routeProjectKey} />
            <SidebarInset className="min-w-0">
              <AppHeader
                title={
                  <>
                    <span ref={header.setSlot} className="contents" />
                    {!header.claimed && (
                      <ShellHeaderTitle
                        route={route}
                        projectName={projectName}
                        issueIdentifier={issueQuery.data?.identifier ?? null}
                        issueId={issueQuery.data?.id ?? null}
                        issueAncestors={issueQuery.data?.ancestors ?? []}
                      />
                    )}
                  </>
                }
                hasProject={!!routedProject}
                showAgents={route.home ? hasAgents : !!project}
                onOpenCommand={() => overlays.setShowCommand(true)}
                onNewIssue={openNewIssue}
                panelOpen={panelOpen}
                onTogglePanel={() => togglePanel(sidePanel.tab)}
              />
              <ShellNotice />
              <DesktopNotificationsPrompt />

              {errorMsg && !forbidden && (
                <div className="border-b border-destructive/50 bg-destructive/10 px-4 py-2 text-sm text-destructive">
                  {errorMsg}
                </div>
              )}

              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                  <ShellBody
                    home={route.home}
                    forbidden={forbidden}
                    locked={locked || workspaceLocked}
                    hasProject={!!routedProject}
                    hasError={!!errorMsg}
                    projectsLoaded={projectsLoaded}
                    projectCount={projects.length}
                  >
                    <DialogPlaceProvider
                      value={routedProject && projectPlace(routedProject.project)}
                    >
                      <IssueOrderCtx.Provider value={publishIssueOrder}>
                        <IssueRefsProvider refs={issueRefs}>{children}</IssueRefsProvider>
                      </IssueOrderCtx.Provider>
                    </DialogPlaceProvider>
                  </ShellBody>
                </div>

                {hasAgents && (route.home || project) && (
                  <AgentsPanel
                    project={routedProject}
                    projectKey={routeProjectKey}
                    panel={sidePanel}
                    onClose={closePanel}
                    chatRequest={chatRequest}
                    onChatRequestHandled={() => setChatRequest(null)}
                    runId={openRunId}
                    onOpenRun={setOpenRunId}
                  />
                )}
              </div>
            </SidebarInset>

            {agentEditor && agentSheet?.(agentEditor, () => setAgentEditor(null))}
            <CommandLayer
              open={overlays.showCommand}
              onOpenChange={overlays.setShowCommand}
              projects={projects}
              currentProjectKey={routeProjectKey}
              onBoard={onBoard}
              view={editor.view}
              currentIssueId={currentIssueId}
              onViewChange={editor.changeView}
              onNewIssue={openNewIssue}
              // Handled by the work items selection provider (mounted only with a
              // layout); the constant matches BOARD_SELECT_ALL_EVENT in useSelection.
              onSelectAll={() => window.dispatchEvent(new Event('board:select-all'))}
              onNewInitiative={() => overlays.setShowNewInitiative(true)}
              onNewProject={openNewProject}
              onSelectProject={openProject}
              onOpenIssue={(seq) =>
                routeProjectKey && router.push(issuePath(ws, routeProjectKey, seq))
              }
              onIssueDeleted={onIssueDeleted}
              onToggleChat={() => togglePanel('chat')}
              onToggleRuns={() => togglePanel('runs')}
            />

            <IssueRefsProvider refs={issueRefs}>
              <ShellOverlays
                project={project}
                projectKey={projectKey}
                home={route.home}
                newProjectTeamId={newProjectTeamId}
                overlays={overlays}
                issueOrder={issueOrder}
                namedProjectKey={namedProjectKey}
                onNameIssueProject={(issueId, projectRef) => setNamedIssue({ issueId, projectRef })}
              />
            </IssueRefsProvider>
          </SidebarProvider>
        </IssueOpenerCtx.Provider>
      </ClosedWorkItemsCtx.Provider>
    </ShellProvider>
  );
}
