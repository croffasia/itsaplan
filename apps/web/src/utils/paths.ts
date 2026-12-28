// Path builders for the planner routes. The project, the open view and the open
// settings section live in the URL, so these are the single source of truth —
// see the app/[workspaceSlug] route tree.
//
// Every page of a workspace sits under its slug (`ws` below): /acme, /acme/ops/MKT.
// A project is addressed by its ref, "<teamRef>.<key>" (Project.ref), which is also
// what the API takes wherever a route names {projectKey}. The team's slug starts with
// a letter and carries no dot, so the first dot splits the two.
import type { StartPage } from '@/lib/api/endpoints/userPreferences';

// True on the page at href and on every page below it.
export function isPathWithin(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function splitProjectRef(ref: string): { teamRef: string; key: string } {
  const dot = ref.indexOf('.');
  return { teamRef: ref.slice(0, dot), key: ref.slice(dot + 1) };
}

export const projectRefOf = (teamRef: string, key: string) => `${teamRef}.${key}`;

// Empty where no workspace is known, such as a public share page, so a path built there stays
// on this origin (/ops/issue/MKT-42) and never turns into a host (//ops/issue/MKT-42).
export const workspaceRootPath = (ws: string) => (ws ? `/${encodeURIComponent(ws)}` : '');

export const projectPath = (ws: string, ref: string) => {
  const { teamRef, key } = splitProjectRef(ref);
  return `${workspaceRootPath(ws)}/${encodeURIComponent(teamRef)}/${encodeURIComponent(key)}`;
};

export const viewPath = (ws: string, ref: string, viewId: number | null) =>
  viewId != null ? `${projectPath(ws, ref)}/view/${viewId}` : projectPath(ws, ref);

export const dashboardsPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/dashboards`;

// Public read-only share pages (no auth). The token is the unguessable share key.
export const shareIssuePath = (token: string) => `/share/issue/${token}`;
export const shareViewPath = (token: string) => `/share/view/${token}`;
export const shareViewCalendarPath = (token: string) => `/share/view/${token}/calendar.ics`;
export const shareDocumentPath = (token: string) => `/share/document/${token}`;

// The absolute share URL to copy, built from the current origin at call time.
export const shareUrl = (path: string) =>
  typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

export const dashboardPath = (ws: string, ref: string, dashboardId: number) =>
  `${dashboardsPath(ws, ref)}/${dashboardId}`;

export const notesPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/notes`;

export const notePath = (ws: string, ref: string, boardId: number) =>
  `${notesPath(ws, ref)}/${boardId}`;

export const documentsPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/docs`;

export const documentPath = (ws: string, ref: string, documentId: number) =>
  `${documentsPath(ws, ref)}/${documentId}`;

export const documentsArchivePath = (ws: string, ref: string) =>
  `${documentsPath(ws, ref)}/archive`;

// A place an edition adds to Docs (see DocumentPlace).
export const documentsPlacePath = (ws: string, ref: string, slug: string) =>
  `${documentsPath(ws, ref)}/-/${encodeURIComponent(slug)}`;

export const settingsPath = (ws: string, ref: string, section: string) =>
  `${projectPath(ws, ref)}/settings/${section}`;

// The AI Team destinations listed in the main sidebar (see useAiTeamSections).
export const aiTeamPath = (ws: string, ref: string, section: string) =>
  `${projectPath(ws, ref)}/agents/${section}`;

// Opens the side panel on the project's agent runs, and on one of them at /<runId>.
export const runnerQueuePath = (ws: string, ref: string) => aiTeamPath(ws, ref, 'queue');

export const inboxPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/inbox`;

// A section of the 'work' group a build adds (see SettingsSection).
export const workSectionPath = (ws: string, ref: string, section: string) =>
  `${projectPath(ws, ref)}/${section}`;

export const aiAgentsPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/agents`;

export const mcpServerPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/mcp`;

export const membersPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/members`;

export const publicSharesPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/public`;

export const trashPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/trash`;

// An issue is addressed by its identifier under its team, not under its project:
// /acme/ops/issue/MKT-42.
export const issuePath = (ws: string, ref: string, sequenceNumber: number) => {
  const { teamRef, key } = splitProjectRef(ref);
  return `${workspaceRootPath(ws)}/${encodeURIComponent(teamRef)}/issue/${encodeURIComponent(key)}-${sequenceNumber}`;
};

export const commentPath = (ws: string, ref: string, sequenceNumber: number, commentId: number) =>
  `${issuePath(ws, ref, sequenceNumber)}#comment-${commentId}`;

// "MKT-42" -> { key: 'MKT', sequenceNumber: 42 }, or null for anything else.
export function parseIssueIdentifier(
  identifier: string,
): { key: string; sequenceNumber: number } | null {
  const match = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/.exec(identifier);
  return match ? { key: match[1], sequenceNumber: Number(match[2]) } : null;
}

export const initiativesPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/initiatives`;

// Each layout of the initiatives list is a route of its own, so a reload or a shared link
// reopens the one the user was on. The list path itself holds no layout: it redirects to the
// one remembered for the project. The filter and the sorting stay in the query string.
const INITIATIVES_VIEWS = ['table', 'timeline'] as const;

export type InitiativesView = (typeof INITIATIVES_VIEWS)[number];

export const isInitiativesView = (value: string): value is InitiativesView =>
  (INITIATIVES_VIEWS as readonly string[]).includes(value);

export const initiativesViewPath = (ws: string, ref: string, view: InitiativesView) =>
  `${initiativesPath(ws, ref)}/${view}`;

// The status tabs of older links to the list. Such a link opens the remembered layout,
// `completed` with the finished statuses shown.
const LEGACY_INITIATIVES_TABS = ['all', 'proposed', 'planned', 'active', 'completed'] as const;

export const isLegacyInitiativesTab = (value: string) =>
  (LEGACY_INITIATIVES_TABS as readonly string[]).includes(value);

// The initiative detail tabs are routes of their own too. A list layout is a word and an
// initiative is a number, so both sit directly under /initiatives.
export type InitiativeTab = 'overview' | 'progress' | 'issues';

export const initiativePath = (
  ws: string,
  ref: string,
  initiativeId: number,
  tab: InitiativeTab = 'overview',
) => {
  const base = `${initiativesPath(ws, ref)}/${initiativeId}`;
  return tab === 'overview' ? base : `${base}/${tab}`;
};

export const cyclesPath = (ws: string, ref: string) => `${projectPath(ws, ref)}/cycles`;

// The cycles list has three tabs, each a route: the cycles at the list path, then their
// timeline and the velocity of the finished ones under a word of their own. A project's
// cycles have no timeline tab: it is drawn only under Home, across teams.
export type CyclesTab = 'cycles' | 'timeline' | 'velocity';
export type ProjectCyclesTab = Exclude<CyclesTab, 'timeline'>;

const cyclesTabSuffix = (tab: CyclesTab) => (tab === 'cycles' ? '' : `/${tab}`);

export const cyclesTabPath = (ws: string, ref: string, tab: ProjectCyclesTab) =>
  `${cyclesPath(ws, ref)}${cyclesTabSuffix(tab)}`;

export type CycleTab = 'issues' | 'progress';

// A tab is a word and a cycle is a number, so both sit directly under /cycles.
// The cycle's tabs are routes of their own, the way the initiative's are.
export const cyclePath = (ws: string, ref: string, cycleId: number, tab: CycleTab = 'issues') => {
  const base = `${cyclesPath(ws, ref)}/${cycleId}`;
  return tab === 'issues' ? base : `${base}/${tab}`;
};

// The workspace's page that belongs to no project, where the app root lands by default.
export const homePath = (ws: string) => workspaceRootPath(ws) || '/';
// A place under the home page: /acme/-/inbox. A team's slug starts with a letter, so the
// `-` segment keeps every name free for these places.
export const homeSectionPath = (ws: string, section: string) =>
  `${workspaceRootPath(ws)}/-/${section}`;

// A request of an agent for approval, opened in the workspace's requests.
export const approvalPath = (ws: string, id: number) =>
  `${homeSectionPath(ws, 'requests')}?approval=${id}`;

// The API reference is instance-wide, so it sits under the home page.
export const apiDocsPath = (ws: string) => homeSectionPath(ws, 'api');
// The inbox of the workspace's projects.
export const homeInboxPath = (ws: string) => homeSectionPath(ws, 'inbox');
export const homeDiscussionsPath = (ws: string) => homeSectionPath(ws, 'discussions');
// One discussion open in Discussions, named as its `open` search parameter reads it.
export const homeDiscussionPath = (ws: string, ref: { kind: string; id: number }) =>
  `${homeDiscussionsPath(ws)}?open=${ref.kind}-${ref.id}`;

// Where the app root sends the user who picked a section as their start page. The section
// opens in the project they were last in (see app/page.tsx).
export const startPagePath = (ws: string, ref: string, startPage: Exclude<StartPage, 'home'>) => {
  switch (startPage) {
    case 'inbox':
      return inboxPath(ws, ref);
    case 'cycles':
      return cyclesPath(ws, ref);
    case 'initiatives':
      return initiativesPath(ws, ref);
    case 'documents':
      return documentsPath(ws, ref);
    case 'notes':
      return notesPath(ws, ref);
    case 'dashboard':
      return dashboardsPath(ws, ref);
    default:
      return projectPath(ws, ref);
  }
};

// The standalone Manage workspace page, reached from the workspace menu. With no team in
// the URL it opens the first team's settings.
export const manageTeamsPath = () => '/account/teams';

// Every section of a team is a route of its own, so each loads only what it shows.
// The team itself is the index of the team, so it carries no section segment.
export type TeamSection =
  | 'info'
  | 'projects'
  | 'members'
  | 'roles'
  | 'integrations'
  | 'git'
  | 'mcp'
  | 'ai-agents'
  | 'queue'
  | 'agent-skills'
  | 'agent-tools'
  | 'approvals'
  | 'analytics'
  | 'notifications';

// A team's settings, under the team's ref (Team.ref): /acme/ops/settings.
export const teamPath = (ws: string, teamRef: string) =>
  `${workspaceRootPath(ws)}/${encodeURIComponent(teamRef)}/settings`;

export const teamSectionPath = (ws: string, teamRef: string, section: TeamSection) =>
  section === 'info' ? teamPath(ws, teamRef) : `${teamPath(ws, teamRef)}/${section}`;

// A workspace's settings, which only its owner and admins open: /acme/settings. `section`
// is one of the settings pages ('info', 'managers') or an id a hosted build adds; without
// one, the path opens the first entry of the workspace's settings menu.
export const workspacePath = (ws: string, section?: string) =>
  section ? `${workspaceRootPath(ws)}/settings/${section}` : `${workspaceRootPath(ws)}/settings`;

// The invitee-facing link an owner shares. Points at this web app's public
// /invite/:token page, which reads the token and shows the accept screen.
export const inviteLink = (origin: string, token: string) => `${origin}/invite/${token}`;

// God mode: instance administration, outside the project shell (see GOD_SECTIONS).
export const godPath = (section: string) => `/god/${section}`;

// The boards, each of them the work items of several projects of the workspace.
export const boardsPath = (ws: string) => homeSectionPath(ws, 'boards');
export const boardPath = (ws: string, boardId: number) => `${boardsPath(ws)}/${boardId}`;

// The dashboards under Home, each of them counting several projects of the workspace.
export const homeDashboardsPath = (ws: string) => homeSectionPath(ws, 'dashboards');
export const homeDashboardPath = (ws: string, dashboardId: number) =>
  `${homeDashboardsPath(ws)}/${dashboardId}`;

// The Docs of every project of the workspace, under its Home, the workspace's own, those of one
// team, and a page of one of them there.
export const homeDocumentsPath = (ws: string) => homeSectionPath(ws, 'docs');
export const homeDocumentsPlacePath = (ws: string, slug: string) =>
  `${homeDocumentsPath(ws)}/-/${encodeURIComponent(slug)}`;
export const homeWorkspaceDocumentsPath = (ws: string) => `${homeDocumentsPath(ws)}/workspace`;
export const homeTeamDocumentsPath = (ws: string, teamRef: string) =>
  `${homeDocumentsPath(ws)}/team/${encodeURIComponent(teamRef)}`;
export const homeProjectDocumentsPath = (ws: string, ref: string) =>
  `${homeDocumentsPath(ws)}/${encodeURIComponent(ref)}`;
export const homeDocumentPath = (ws: string, ref: string, documentId: number) =>
  `${homeProjectDocumentsPath(ws, ref)}/${documentId}`;
// A page of a team's own Docs, and of the workspace's. A project ref always holds a dot, so
// neither segment can name a project.
export const homeTeamDocumentPath = (ws: string, teamRef: string, documentId: number) =>
  `${homeTeamDocumentsPath(ws, teamRef)}/${documentId}`;
export const homeWorkspaceDocumentPath = (ws: string, documentId: number) =>
  `${homeWorkspaceDocumentsPath(ws)}/${documentId}`;

// The cycles of the workspace under Home, on one of the list's tabs, and one cycle there,
// with its tabs as routes.
export const homeCyclesPath = (ws: string) => homeSectionPath(ws, 'cycles');
export const homeCyclesTabPath = (ws: string, tab: CyclesTab) =>
  `${homeCyclesPath(ws)}${cyclesTabSuffix(tab)}`;
export const homeCyclePath = (ws: string, cycleId: number, tab: CycleTab = 'issues') => {
  const base = `${homeCyclesPath(ws)}/${cycleId}`;
  return tab === 'issues' ? base : `${base}/${tab}`;
};

// The velocity of one team's team cycles, opened from the velocity of every team and project.
export const homeTeamVelocityPath = (ws: string, teamRef: string) =>
  `${homeCyclesTabPath(ws, 'velocity')}/${encodeURIComponent(teamRef)}`;

// The initiatives of the workspace under its Home, in one of the list's layouts, and one
// initiative there by its id.
export const homeInitiativesPath = (ws: string) => homeSectionPath(ws, 'initiatives');
export const homeInitiativesViewPath = (ws: string, view: InitiativesView) =>
  `${homeInitiativesPath(ws)}/${view}`;
export const homeInitiativePath = (
  ws: string,
  initiativeId: number,
  tab: InitiativeTab = 'overview',
) => {
  const base = `${homeInitiativesPath(ws)}/${initiativeId}`;
  return tab === 'overview' ? base : `${base}/${tab}`;
};

// Where an initiative opens: in the project `projectRef`, or under Home without one.
export const initiativeLink = (
  ws: string,
  initiativeId: number,
  projectRef: string | null,
  tab: InitiativeTab = 'overview',
) =>
  projectRef == null
    ? homeInitiativePath(ws, initiativeId, tab)
    : initiativePath(ws, projectRef, initiativeId, tab);

// The note boards of every project of the workspace, under its Home, and one of them there.
export const homeNotesPath = (ws: string) => homeSectionPath(ws, 'notes');
export const homeNotePath = (ws: string, ref: string, boardId: number) =>
  `${homeNotesPath(ws)}/${encodeURIComponent(ref)}/${boardId}`;
