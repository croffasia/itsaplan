import type { SkillLibrary } from '@/lib/api/endpoints/agentSkills';
import type { AnalyticsSource } from '@/lib/api/endpoints/analytics';
import type { FeedFilter, FeedOrder } from '@/lib/api/endpoints/activity';
import type { MentionSource } from '@/lib/api/endpoints/mentions';
import type { InboxScope } from '@/lib/api/endpoints/notifications';
import type { WorkItemsSelect } from '@/lib/api/endpoints/projects';

const scimKey = (workspaceId: number | null) =>
  workspaceId === null ? (['god', 'scim'] as const) : (['workspace', workspaceId, 'scim'] as const);

// Query keys shared by every service. Each is a stable tuple; a project/issue id
// or key scopes its entry. Kept in one registry so a mutation in one service can
// invalidate another service's queries by the same key.
export const qk = {
  receivedInvites: ['receivedInvites'] as const,
  joinableWorkspaces: ['joinableWorkspaces'] as const,
  joinableWorkspacesSearch: (search: string) => ['joinableWorkspaces', search] as const,
  joinRequest: (id: number) => ['joinRequest', id] as const,
  agentApprovals: ['agentApprovals'] as const,
  agentApprovalList: (params: unknown) => ['agentApprovals', 'list', params] as const,
  agentApprovalCounts: (scope: unknown, channel: unknown) =>
    ['agentApprovals', 'counts', scope, channel] as const,
  agentApprovalPageCounts: (page: unknown) => ['agentApprovals', 'pageCounts', page] as const,
  agentApproval: (id: number) => ['agentApprovals', 'one', id] as const,
  agentApprovalAssignees: (id: number) => ['agentApprovals', 'one', id, 'assignees'] as const,
  approvalActions: (teamId: number) => ['approvalActions', teamId] as const,
  approvalActionOptions: (teamId: number) => ['approvalActions', teamId, 'options'] as const,
  approvalActionPage: (teamId: number, params: unknown) =>
    ['approvalActions', teamId, params] as const,
  receivedInvitesPage: (userId: string, email: string, params: unknown) =>
    ['receivedInvites', userId, email, params] as const,
  runnerQueue: ['runnerQueue'] as const,
  runningRuns: (projectRef: string | null) => ['runnerQueue', 'running', projectRef] as const,
  workingRuns: ['runnerQueue', 'working'] as const,
  issueAgentRuns: (issueId: number) => ['issueAgentRuns', issueId] as const,
  runTrace: (runId: number) => ['runTrace', runId] as const,
  projects: ['projects'] as const,
  teams: ['teams'] as const,
  // One team: its counters and what the caller may do with what it holds.
  team: (teamId: number) => ['team', teamId] as const,
  workspaces: ['workspaces'] as const,
  slug: (slug: string) => ['slug', slug] as const,
  // One workspace a caller manages. Its managers, candidates and settings sit under it, so
  // invalidating the workspace refreshes all of them.
  workspace: (workspaceId: number) => ['workspace', workspaceId] as const,
  workspaceManagers: (workspaceId: number) => ['workspace', workspaceId, 'managers'] as const,
  workspaceNotifications: (workspaceId: number) =>
    ['workspace', workspaceId, 'notifications'] as const,
  workspaceSlack: (workspaceId: number) => ['workspace', workspaceId, 'slack'] as const,
  workspaceDiscord: (workspaceId: number) => ['workspace', workspaceId, 'discord'] as const,
  workspaceManagerCandidates: (workspaceId: number, search: string) =>
    ['workspace', workspaceId, 'managers', 'candidates', search] as const,
  scim: scimKey,
  scimGroups: (workspaceId: number | null) => [...scimKey(workspaceId), 'groups'] as const,
  scimProjects: (workspaceId: number | null) => [...scimKey(workspaceId), 'projects'] as const,
  teamProjectDefaults: (teamId: number) => ['team', teamId, 'project-defaults'] as const,
  // The project templates of a workspace and those its teams see share one root, since
  // saving or deleting one changes the lists of every team.
  projectTemplates: ['project-templates'] as const,
  teamProjectTemplates: (teamId: number) => ['project-templates', 'team', teamId] as const,
  teamProjectTemplate: (teamId: number, templateId: number) =>
    ['project-templates', 'team', teamId, templateId] as const,
  workspaceProjectTemplates: (workspaceId: number) =>
    ['project-templates', 'workspace', workspaceId] as const,
  workspaceProjectTemplate: (workspaceId: number, templateId: number) =>
    ['project-templates', 'workspace', workspaceId, templateId] as const,
  importedTemplatePreview: (workspaceId: number, template: unknown) =>
    ['project-templates', 'workspace', workspaceId, 'import', template] as const,
  projectTemplatePreview: (workspaceId: number, projectId: number, include: unknown) =>
    ['project-templates', 'workspace', workspaceId, 'preview', projectId, include] as const,
  templatePublisher: (workspaceId: number) => ['template-publisher', workspaceId] as const,
  // The members of a team and the projects it owns, each read by its own section. A
  // page is scoped by the search term and the window it was read with.
  teamMembers: (teamId: number, params: unknown) => ['team', teamId, 'members', params] as const,
  teamProjects: (teamId: number, params: unknown) => ['team', teamId, 'projects', params] as const,
  // Every project of the team, for the pickers and the MCP switches that act on all
  // of them.
  teamProjectOptions: (teamId: number) => ['team', teamId, 'projects', 'options'] as const,
  // The same projects with where one member of the team stands in each.
  teamMemberProjects: (teamId: number, userId: string) =>
    ['team', teamId, 'projects', 'member', userId] as const,
  // Every list of a team's projects, for a write that changes what they show.
  anyTeamProjects: (teamId: number) => ['team', teamId, 'projects'] as const,
  // One project the team owns, loaded when its row is opened, and one page of its
  // members (the search term and the window scope the entry).
  teamProject: (teamId: number, projectId: number) =>
    ['team', teamId, 'project', projectId] as const,
  teamProjectMembers: (teamId: number, projectId: number, params: unknown) =>
    ['team', teamId, 'project', projectId, 'members', params] as const,
  // Every team detail and every project of one, for a write that changes what any
  // of them shows (a project gained or lost a member).
  anyTeam: ['team'] as const,
  // The notification settings of a team that still has its own.
  notificationSettings: (teamId: number) => ['notificationSettings', teamId] as const,
  // The board scaffold (columns/types/labels/fields/viewer) for a project.
  project: (projectKey: string) => ['workItems', projectKey] as const,
  // Every project scaffold, for a write outside the project that changes what one
  // of them shows (a team setting the project inherits).
  anyProject: ['workItems'] as const,
  // The board's issues, their relations and the change marker for a project.
  // Split from the scaffold so issue writes and live-refresh touch only the
  // issues, not the scaffold.
  boardIssues: (projectKey: string) => ['boardIssues', projectKey] as const,
  anyBoardIssues: ['boardIssues'] as const,
  // Projects loaded in one call that fills the project, boardIssues and cycleOptions keys of
  // each of them.
  projectsWorkItems: (select: WorkItemsSelect) => ['projectsWorkItems', select] as const,
  // The boards the caller sees, of every workspace.
  boards: ['boards'] as const,
  // The Home dashboards the caller sees, of every workspace.
  homeDashboards: ['homeDashboards'] as const,
  // The signed-in user's favorites in a workspace, the list behind the rail's star. The stars of
  // issues read it too.
  favorites: (workspaceId: number) => ['favorites', workspaceId] as const,
  anyFavorites: ['favorites'] as const,
  // A project's archived issues.
  archivedIssues: (projectKey: string) => ['archivedIssues', projectKey] as const,
  // Command-palette issue search: a project, the search term, and whether the other
  // projects' hits are shown beside these.
  issueSearch: (projectKey: string, q: string, allProjects: boolean) =>
    ['issueSearch', projectKey, q, allProjects] as const,
  recentIssues: (projectKey: string, ids: number[]) => ['recentIssues', projectKey, ids] as const,
  issueSubtree: (projectKey: string, ids: number[]) => ['issueSubtree', projectKey, ids] as const,
  issueSearchAll: (q: string, excludeProjectId: number | null) =>
    ['issueSearchAll', q, excludeProjectId] as const,
  columnIssueCount: (projectKey: string, columnId: number) =>
    ['columnIssueCount', projectKey, columnId] as const,
  labelIssueCount: (projectKey: string, labelId: number) =>
    ['labelIssueCount', projectKey, labelId] as const,
  issueTypeIssueCount: (projectKey: string, typeId: number) =>
    ['issueTypeIssueCount', projectKey, typeId] as const,
  // The project's auto-archive thresholds and subtask automations (the
  // Configuration settings section).
  autoArchive: (projectKey: string) => ['autoArchive', projectKey] as const,
  subtaskAutomation: (projectKey: string) => ['subtaskAutomation', projectKey] as const,
  // The project's repository integration settings (the Repositories settings section).
  gitSettings: (projectKey: string) => ['gitSettings', projectKey] as const,
  gitConnections: (projectKey: string) => ['gitConnections', projectKey] as const,
  gitAvailableRepositories: (projectKey: string, connectionId: number, search: string) =>
    ['gitConnections', projectKey, connectionId, 'repositories', search] as const,
  gitRepositoryMapping: (projectKey: string, repositoryId: number) =>
    ['gitConnections', projectKey, 'mapping', repositoryId] as const,
  views: (projectKey: string) => ['views', projectKey] as const,
  anyViews: ['views'] as const,
  // Every action of the project; the quick actions sit under it, so both refresh together.
  actions: (projectKey: string) => ['actions', projectKey] as const,
  quickActions: (projectKey: string) => ['actions', projectKey, 'quick'] as const,
  webhooks: (projectKey: string) => ['webhooks', projectKey] as const,
  webhookEventTypes: (projectKey: string) => ['webhookEventTypes', projectKey] as const,
  webhookDeliveries: (webhookId: number) => ['webhookDeliveries', webhookId] as const,
  webhookSecret: (webhookId: number) => ['webhookSecret', webhookId] as const,
  // The project's import jobs (the Import/Export settings section).
  importJobs: (projectKey: string) => ['importJobs', projectKey] as const,
  importJobLog: (id: number) => ['importJobLog', id] as const,
  // The mapping review preview for one candidate Plane project, before a job exists.
  planePreview: (projectKey: string, planeProjectId: string) =>
    ['planePreview', projectKey, planeProjectId] as const,
  // The same preview for one Linear team's workflow states.
  linearPreview: (projectKey: string, teamId: string) =>
    ['linearPreview', projectKey, teamId] as const,
  // The same preview for one Trello board's lists and members.
  trelloPreview: (projectKey: string, boardId: string) =>
    ['trelloPreview', projectKey, boardId] as const,
  // Saved dashboards (the analytics tabs) and the read-only metrics behind their
  // widgets. `kind` names the metric (stats/pulse/throughput/breakdown/...) and
  // `params` scopes it to the widget's query (window, filters).
  dashboards: (projectKey: string) => ['dashboards', projectKey] as const,
  // A space's Docs: a project's ref, `team:<id>` or `workspace:<id>` (DocumentSpaceKey).
  documents: (spaceKey: string, q = '', archived = false) =>
    ['documents', spaceKey, 'list', archived ? 'archived' : 'active', q] as const,
  documentLists: (spaceKey: string) => ['documents', spaceKey, 'list'] as const,
  anyDocuments: ['documents'] as const,
  documentLocation: (documentId: number) => ['documentLocation', documentId] as const,
  // Under the lists, so the Docs live refresh and every page write refresh it too.
  documentsForYou: (spaceKey: string) => ['documents', spaceKey, 'list', 'forYou'] as const,
  // Under the lists too. One workspaceDocuments call fills it and forYou for each of its spaces.
  documentsHome: (spaceKey: string, opened: number[]) =>
    ['documents', spaceKey, 'list', 'home', opened.join(',')] as const,
  workspaceDocumentsAll: () => ['workspaceDocuments'] as const,
  workspaceDocuments: (workspaceId: number, projectIds: number[]) =>
    ['workspaceDocuments', workspaceId, projectIds.join(',')] as const,
  // A search across spaces is under no space's lists, so a page write refreshes every one
  // through this prefix.
  workspaceDocumentsSearches: () => ['workspaceDocumentsSearch'] as const,
  workspaceDocumentsSearch: (workspaceId: number, projectIds: number[], q: string) =>
    ['workspaceDocumentsSearch', workspaceId, projectIds.join(','), q] as const,
  documentSpaceSettings: (spaceKey: string) => ['documents', spaceKey, 'settings'] as const,
  documentAccessCandidates: (spaceKey: string) =>
    ['documents', spaceKey, 'accessCandidates'] as const,
  projectShares: (projectKey: string) => ['project-shares', projectKey] as const,
  document: (spaceKey: string, documentId: number) =>
    ['documents', spaceKey, 'document', documentId] as const,
  documentRevisions: (spaceKey: string, documentId: number) =>
    ['documents', spaceKey, 'document', documentId, 'revisions'] as const,
  documentComments: (spaceKey: string, documentId: number) =>
    ['documents', spaceKey, 'document', documentId, 'comments'] as const,
  documentAssets: (spaceKey: string, documentId: number) =>
    ['documents', spaceKey, 'document', documentId, 'assets'] as const,
  linkableDocuments: (projectKey: string, q: string) =>
    ['linkableDocuments', projectKey, q] as const,
  documentIssueLinks: (spaceKey: string, documentId: number) =>
    ['documents', spaceKey, 'document', documentId, 'issues'] as const,
  // Who the "@" menu offers where a mention is written. A document's sits under the
  // document, so what refreshes the document refreshes it too.
  mentionCandidates: (source: MentionSource) => {
    if (source.on === 'document')
      return [
        'documents',
        source.spaceKey,
        'document',
        source.documentId,
        'mentions',
        source.place,
      ] as const;
    if (source.on === 'initiative')
      return ['mentionCandidates', 'initiative', source.initiativeId] as const;
    return ['mentionCandidates', source.projectKey, source.place, !!source.internal] as const;
  },
  issueDocumentLinks: (projectKey: string, issueId: number) =>
    ['documents', projectKey, 'issue', issueId] as const,
  initiativeDocumentLinks: (projectKey: string, initiativeId: number) =>
    ['documents', projectKey, 'initiative', initiativeId] as const,
  // The same across the projects, under Home.
  initiativeDocumentLinksAcross: (initiativeId: number) =>
    ['documents', 'across', 'initiative', initiativeId] as const,
  // Note boards (the notes canvases): one board with its canvas, and who it can be shared with.
  noteBoard: (projectKey: string, boardId: number) =>
    ['noteBoards', projectKey, 'board', boardId] as const,
  noteBoardAccessCandidates: (projectKey: string) =>
    ['noteBoards', projectKey, 'accessCandidates'] as const,
  // The Notes lists. Under no project, so a board write refreshes every one through the prefix.
  projectsNoteBoardsAll: () => ['projectsNoteBoards'] as const,
  // One page of the boards of these projects, scoped by the window and the filters it was read with.
  projectsNoteBoards: (projectIds: number[], params: unknown) =>
    ['projectsNoteBoards', 'list', projectIds.join(','), params] as const,
  noteBoardCreatorOptions: (projectIds: number[]) =>
    ['projectsNoteBoards', 'creators', projectIds.join(',')] as const,
  noteBoardProjectOptions: (projectIds: number[]) =>
    ['projectsNoteBoards', 'projects', projectIds.join(',')] as const,
  agentAnalytics: (teamId: number, days: number, projectIds: number[]) =>
    ['agentAnalytics', teamId, days, projectIds] as const,
  workspaceAgentAnalytics: (workspaceId: number, days: number) =>
    ['workspaceAgentAnalytics', workspaceId, days] as const,
  // The model prices of a workspace: the models it uses, and pages of the built-in table.
  modelPrices: (workspaceId: number) => ['modelPrices', workspaceId] as const,
  usedModelPrices: (workspaceId: number) => ['modelPrices', workspaceId, 'used'] as const,
  modelPriceCatalog: (workspaceId: number, params: unknown) =>
    ['modelPrices', workspaceId, 'catalog', params] as const,
  // The metrics of one project, or of several together under their ids.
  analytics: (source: AnalyticsSource, kind: string, params?: unknown) =>
    [
      'analytics',
      'projectKey' in source ? source.projectKey : source.projectIds.join(','),
      kind,
      params ?? {},
    ] as const,
  analyticsForProject: (projectKey: string) => ['analytics', projectKey] as const,
  // Project membership and invite links (the Members section).
  members: (projectKey: string) => ['members', projectKey] as const,
  // One page of them. Under the key above, so a membership write invalidates every
  // page with the one call.
  memberPage: (projectKey: string, params: unknown) =>
    ['members', projectKey, 'page', params] as const,
  // Every project's member list, for a write that changes what any of them resolves
  // to (a role edited on the team they belong to).
  anyMembers: ['members'] as const,
  invites: (projectKey: string) => ['invites', projectKey] as const,
  anyInvites: ['invites'] as const,
  // Who a project can be filled from: the members of its team who are not in it yet.
  memberCandidates: (projectKey: string) => ['members', projectKey, 'candidates'] as const,
  // The invites of a team, including the ones into its projects.
  teamInvites: (teamId: number) => ['teamInvites', teamId] as const,
  anyTeamInvites: ['teamInvites'] as const,
  inviteCandidates: (teamId: number, search: string) =>
    ['teamInvites', teamId, 'candidates', search] as const,
  inviteSearch: ['inviteSearch'] as const,
  // The roles a team offers, which is what every project of it assigns from. The
  // permission catalog is app-static, so it is scoped to no team.
  teamRoles: (teamId: number, params: unknown) => ['teamRoles', teamId, params] as const,
  teamRoleOptions: (teamId: number) => ['teamRoles', teamId, 'options'] as const,
  anyTeamRoles: (teamId: number) => ['teamRoles', teamId] as const,
  roleUsage: (teamId: number, roleId: number) => ['roleUsage', teamId, roleId] as const,
  anyRoleUsage: ['roleUsage'] as const,
  permissionCatalog: ['permissionCatalog'] as const,
  // A team's AI agents (its Agents section), and the ones working in one of its
  // projects (the project's read-only list). The action catalog is team-scoped on the
  // API, so it hangs off the same key with a 'tools' tail.
  aiAgents: (teamId: number, projectId?: number) =>
    ['aiAgents', teamId, projectId ?? 'all'] as const,
  agentDirectory: (teamId: number, projectId: number) =>
    ['aiAgents', teamId, projectId, 'directory'] as const,
  anyAiAgents: ['aiAgents'] as const,
  teamAiAgents: (teamId: number) => ['aiAgents', teamId] as const,
  agentTools: (teamId: number) => ['aiAgents', teamId, 'tools'] as const,
  // The skills enabled on one agent (the agent editor's Skills tab).
  agentSkillLinks: (teamId: number, agentId: number) =>
    ['aiAgents', teamId, agentId, 'skills'] as const,
  // An agent's triggered run history (the runs sidebar).
  agentRuns: (teamId: number, agentId: number) => ['aiAgents', teamId, agentId, 'runs'] as const,
  invocationSecret: (teamId: number, agentId: number) =>
    ['aiAgents', teamId, agentId, 'invocationSecret'] as const,
  agentSchedules: (projectKey: string) => ['agentSchedules', projectKey] as const,
  // One page of them: the window scopes the entry.
  agentSchedulePage: (projectKey: string, params: unknown) =>
    ['agentSchedules', projectKey, 'page', params] as const,
  agentScheduleRuns: (projectKey: string, scheduleId: number) =>
    ['agentSchedules', projectKey, scheduleId, 'runs'] as const,
  // The schedule types this instance runs, and the agents a project's schedules have, for the
  // list's filters.
  agentScheduleTypes: ['agentScheduleTypes'] as const,
  agentScheduleAgents: (projectKey: string) => ['agentSchedules', projectKey, 'agents'] as const,
  // The schedules of a workspace's projects under Home: a page, the agents they have and their
  // projects.
  workspaceAgentSchedules: ['workspaceAgentSchedules'] as const,
  workspaceAgentSchedulePage: (workspaceId: number, read: unknown) =>
    ['workspaceAgentSchedules', workspaceId, 'page', read] as const,
  workspaceAgentScheduleAgents: (workspaceId: number, projectIds: number[] | null) =>
    ['workspaceAgentSchedules', workspaceId, 'agents', projectIds] as const,
  workspaceAgentScheduleProjects: (workspaceId: number, projectIds: number[] | null) =>
    ['workspaceAgentSchedules', workspaceId, 'projects', projectIds] as const,
  // The agents of a workspace's teams under Home: a page and their model providers.
  workspaceAiAgents: ['workspaceAiAgents'] as const,
  workspaceAiAgentPage: (workspaceId: number, read: unknown) =>
    ['workspaceAiAgents', workspaceId, 'page', read] as const,
  workspaceAgentProviders: (workspaceId: number, pick: unknown) =>
    ['workspaceAiAgents', workspaceId, 'providers', pick] as const,
  // The agents the caller may chat with from Home of a workspace, and what they may do with
  // agents there.
  homeChatAgents: ['aiAgents', 'home'] as const,
  agentAccess: (workspaceId: number) => ['aiAgents', 'access', workspaceId] as const,
  // The caller's chat threads with the agents of a project, or of a workspace's Home
  // (useChatKey), which are the chat history, and the transcript of one thread (restored when
  // a thread is opened). A search is a list of its own, so the unsearched list stays cached
  // while one is typed.
  chatThreadLists: (chatKey: string) => ['aiAgents', chatKey, 'threadList'] as const,
  chatThreads: (chatKey: string, q = '') => ['aiAgents', chatKey, 'threadList', q] as const,
  // The starred ones: the group on top of the history, and what the star of the open chat
  // reads its state from.
  favoriteChatThreads: (chatKey: string) => ['aiAgents', chatKey, 'favoriteThreads'] as const,
  chatAgentRanking: (chatKey: string) => ['aiAgents', chatKey, 'ranking'] as const,
  agentThreadMessages: (projectKey: string | null, agentId: number, threadId: string) =>
    ['aiAgents', projectKey, agentId, 'threads', threadId] as const,
  // Everything integration-scoped. A credential belongs to the team, so changing one
  // is invalidated at this prefix: the pickers its projects fill from go stale too.
  integrations: ['integrations'] as const,
  // One page of the team's stored credentials (its Integrations tab); the window
  // scopes the entry. The integration catalog and an LLM provider's models sit beside
  // it, under the same team prefix.
  teamCredentialPage: (teamId: number, params: unknown) =>
    ['integrations', 'team', teamId, 'page', params] as const,
  integrationCatalog: (teamId: number) => ['integrations', 'team', teamId, 'catalog'] as const,
  integrationModels: (teamId: number, provider: string) =>
    ['integrations', 'team', teamId, 'models', provider] as const,
  // The connected integrations as picker options, under the same prefix so a
  // credential mutation refreshes them too.
  integrationOptions: (teamId: number, kind?: string) =>
    ['integrations', 'team', teamId, 'options', kind ?? 'all'] as const,
  // Teams and workspaces can have the same numeric id.
  anyAgentSkills: ['agentSkills'] as const,
  agentSkills: (library: SkillLibrary) => ['agentSkills', library] as const,
  agentSkillPage: (library: SkillLibrary, params: unknown) =>
    ['agentSkills', library, 'page', params] as const,
  agentSkillOptions: (teamId: number) => ['agentSkills', { teamId }, 'options'] as const,
  agentSkill: (library: SkillLibrary, skillId: number) =>
    ['agentSkills', library, 'skill', skillId] as const,
  // The team's configured tools (its Tools section) and the tools enabled on one agent
  // (the agent editor's Tools section).
  configuredTools: (teamId: number) => ['configuredTools', teamId] as const,
  configuredToolPage: (teamId: number, params: unknown) =>
    ['configuredTools', teamId, 'page', params] as const,
  configuredToolOptions: (teamId: number) => ['configuredTools', teamId, 'options'] as const,
  agentToolLinks: (teamId: number, agentId: number) =>
    ['aiAgents', teamId, agentId, 'tool-configs'] as const,
  issue: (id: number) => ['issue', id] as const,
  issueDevelopmentRepositories: (id: number) =>
    ['issue', id, 'development', 'repositories'] as const,
  issueDevelopmentPullRequests: (id: number, repositoryId: number, state: 'open' | 'all') =>
    ['issue', id, 'development', 'repositories', repositoryId, 'pullRequests', state] as const,
  issueDevelopmentBranches: (id: number, repositoryId: number) =>
    ['issue', id, 'development', 'repositories', repositoryId, 'branches'] as const,
  // Under the issue prefix, so every issue mutation refreshes the cycles with it.
  issueCycles: (id: number) => ['issue', id, 'cycles'] as const,
  anyIssue: ['issue'] as const,
  // Resolving an issue by its project-scoped number (the identifier-based URL).
  issueBySeq: (projectKey: string, seq: number) => ['issueBySeq', projectKey, seq] as const,
  // Every read of one issue's feed sits under this key, so invalidating it refreshes
  // them all.
  feed: (id: number) => ['feed', id] as const,
  flatFeed: (id: number, filter: FeedFilter | null, order: FeedOrder) =>
    ['feed', id, 'flat', filter, order] as const,
  // The same feed split by status, paged on its own.
  groupedFeed: (id: number, filter: FeedFilter | null, order: FeedOrder) =>
    ['feed', id, 'grouped', filter, order] as const,
  feedCounts: (id: number) => ['feed', id, 'counts'] as const,
  // The status stretches of the timeline view, and the entries of one stretch read
  // when it is opened. Both keyed under the feed, so every existing feed
  // invalidation refreshes them too.
  timeline: (id: number) => ['feed', id, 'timeline'] as const,
  timelineItems: (id: number, from: string, to: string | null) =>
    ['feed', id, 'timelineItems', from, to] as const,
  // Initiatives: the lists of a project or a Home scope (params narrow, group and page them),
  // under one prefix that a change to an initiative is written through, one initiative, and one
  // initiative's activity feed.
  initiatives: (scopeKey: string, params: unknown) =>
    ['initiatives', 'list', scopeKey, params] as const,
  initiativeGroups: (scopeKey: string, grouping: string, params: unknown) =>
    ['initiatives', 'list', scopeKey, 'groups', grouping, params] as const,
  initiativeLists: ['initiatives', 'list'] as const,
  // A project's open initiatives, as filter and chart options, narrowed by the typed search.
  initiativeOptions: (projectKey: string, params: Record<string, unknown>) =>
    ['initiatives', projectKey, 'options', params] as const,
  // The initiatives the issue picker offers, in a project or across the workspace.
  linkableInitiatives: (workspaceId: number, params: Record<string, unknown>) =>
    ['initiatives', 'workspace', workspaceId, 'linkable', params] as const,
  // The labels an initiative, or a new one of a team, may take.
  initiativeLabelOptions: (workspaceId: number, params: Record<string, unknown>) =>
    ['initiatives', 'workspace', workspaceId, 'labels', params] as const,
  // The viewer's initiatives that Home's Initiatives tab lists, by the last day it covers.
  awaitingInitiatives: (workspaceId: number, dueTo: string) =>
    ['initiatives', 'workspace', workspaceId, 'awaiting', dueTo] as const,
  // What the viewer may do with a workspace's initiatives, and who may own one.
  initiativePermissions: (workspaceId: number) =>
    ['initiatives', 'workspace', workspaceId, 'permissions'] as const,
  initiativeOwnerOptions: (workspaceId: number) =>
    ['initiatives', 'workspace', workspaceId, 'owners'] as const,
  // Command-palette initiative search; a null projectId searches every project.
  initiativeSearch: (q: string, projectId: number | null) =>
    ['initiativeSearch', q, projectId] as const,
  initiative: (id: number) => ['initiative', id] as const,
  // Under the initiative's own key, so what refreshes the initiative refreshes it too.
  initiativeReport: (id: number) => ['initiative', id, 'report'] as const,
  initiativeProgress: (id: number) => ['initiative', id, 'progress'] as const,
  initiativeFeed: (id: number) => ['initiativeFeed', id] as const,
  // Prefix keys: issue mutations invalidate every initiative query without
  // knowing the id (see invalidateInitiatives in issues.service).
  anyInitiative: ['initiative'] as const,
  anyInitiativeFeed: ['initiativeFeed'] as const,
  anyInitiatives: ['initiatives'] as const,
  // Cycles: a project's list and one cycle. Issue mutations invalidate the whole
  // 'cycles' subtree, since planning an issue moves a cycle's progress. The list the
  // page reads is split in two — what is still planned, and the paged archive —
  // under the same prefix, so one invalidation covers them and the velocity.
  cycles: (projectKey: string) => ['cycles', projectKey] as const,
  plannedCycles: (projectKey: string) => ['cycles', projectKey, 'planned'] as const,
  cycleOptions: (projectKey: string) => ['cycles', projectKey, 'options'] as const,
  completedCycles: (projectKey: string) => ['cycles', projectKey, 'completed'] as const,
  cycleVelocity: (projectKey: string) => ['cycles', projectKey, 'velocity'] as const,
  teamCycleVelocity: (teamId: number) => ['cycles', 'team', teamId, 'velocity'] as const,
  // The workspace's cycles under Home, narrowed to some projects or not (`ids` null).
  homeCycles: (workspaceId: number, ids: number[] | null) =>
    ['cycles', 'home', workspaceId, ids?.join(',') ?? 'all'] as const,
  plannedHomeCycles: (workspaceId: number, ids: number[] | null) =>
    ['cycles', 'home', workspaceId, ids?.join(',') ?? 'all', 'planned'] as const,
  completedHomeCycles: (workspaceId: number, ids: number[] | null) =>
    ['cycles', 'home', workspaceId, ids?.join(',') ?? 'all', 'completed'] as const,
  homeCycleVelocity: (workspaceId: number, ids: number[] | null) =>
    ['cycles', 'home', workspaceId, ids?.join(',') ?? 'all', 'velocity'] as const,
  // The running cycles a dashboard shows, and their load, of a project (its key) or of Home
  // (`workspace:<id>:<ids>`).
  activeCycles: (place: string) => ['cycles', 'active', place] as const,
  activeLoad: (place: string) => ['cycles', 'active', place, 'load'] as const,
  // A list in groups, of a project (its key) or of Home (`workspace:<id>:<ids>`).
  cycleGroups: (place: string, params: object) => ['cycles', 'groups', place, params] as const,
  cyclePermissions: (workspaceId: number) => ['cycles', 'permissions', workspaceId] as const,
  cycleMode: (teamId: number) => ['cycles', 'mode', teamId] as const,
  cycle: (id: number) => ['cycle', id] as const,
  // Under the cycle's key, so what refreshes the cycle refreshes its report and capacity.
  cycleReport: (id: number) => ['cycle', id, 'report'] as const,
  cycleCapacity: (id: number) => ['cycle', id, 'capacity'] as const,
  anyCycles: ['cycles'] as const,
  anyCycle: ['cycle'] as const,
  attachments: (id: number) => ['attachments', id] as const,
  initiativeAttachments: (id: number) => ['initiativeAttachments', id] as const,
  // The time entries of one issue. Their sum comes with the issue, so a write
  // refreshes that read too.
  worklogs: (id: number) => ['worklogs', id] as const,
  // The notifications of an inbox (the list, scoped by the active filters), and their unread
  // count (a badge + live-refresh target).
  notifications: (scope: InboxScope | null, filters?: unknown) =>
    ['notifications', scope, filters ?? {}] as const,
  notificationsUnread: (scope: InboxScope | null) => ['notificationsUnread', scope] as const,
  // A workspace's list and its unread count share the 'discussions' prefix, so one
  // invalidation covers both; a discussion's messages sit under its header.
  discussions: (workspaceId: number, search: string) =>
    ['discussions', workspaceId, 'list', search] as const,
  discussionsUnread: (workspaceId: number) => ['discussions', workspaceId, 'unread'] as const,
  discussion: (kind: string, id: number) => ['discussion', kind, id] as const,
  discussionMessages: (kind: string, id: number) => ['discussion', kind, id, 'messages'] as const,
  // The unread count across every workspace (the app icon badge).
  notificationsUnreadTotal: ['notificationsUnreadTotal'] as const,
  // The home page's lists over the projects of its scope: null stands for every project.
  homeIssues: (list: string, projectIds: number[] | null) =>
    ['homeIssues', list, projectIds] as const,
  homeCounts: (projectIds: number[] | null, dueTo: string, cycleEndTo: string) =>
    ['homeCounts', projectIds, dueTo, cycleEndTo] as const,
  // The newest notifications across every workspace, read or not (desktop notifications).
  notificationsLatest: ['notificationsLatest'] as const,
  // The signed-in user's WebAuthn passkeys (account security page).
  passkeys: ['passkeys'] as const,
  // The OAuth applications the signed-in user authorized (account security page).
  connectedApps: ['connectedApps'] as const,
  // The auth providers better-auth reports for the signed-in user (accounts page).
  linkedAccounts: ['linkedAccounts'] as const,
  // What a provider reports about one of them: the connected Google address.
  linkedAccountInfo: (id: string) => ['linkedAccounts', id] as const,
  gitAccounts: ['gitAccounts'] as const,
  // The signed-in user's notification preferences in every project, and the accounts the
  // notifications go to: one per Telegram bot, one per Slack workspace, and Discord
  // (notifications page).
  notificationPreferences: ['notificationPreferences'] as const,
  telegramAccounts: ['telegramAccounts'] as const,
  slackAccounts: ['slackAccounts'] as const,
  discordAccount: ['discordAccount'] as const,
  // Whether the instance sends Web Push, the browsers the signed-in user turned it on in,
  // and this browser's own subscription and permission.
  pushConfig: ['pushConfig'] as const,
  pushDevices: ['pushDevices'] as const,
  pushBrowser: ['pushBrowser'] as const,
  // The instance sign-in policy, including which social providers are configured.
  authConfig: ['authConfig'] as const,
  // The name an MCP client registered with, shown on the OAuth consent page.
  oauthClientName: (clientId: string) => ['oauthClientName', clientId] as const,
  // The signed-in user's personal API keys (API keys page).
  apiKeys: ['apiKeys'] as const,
  // The signed-in user's interface preferences (timezone, theme, issue open mode,
  // start page). Read app-wide, not just on the preferences page.
  accountPreferences: ['accountPreferences'] as const,
  // Instance administration (god mode): the sign-in policy, the mail provider, the
  // sign-in providers (Google and OIDC) and the Telegram bot. Not scoped to a project.
  instanceAuthSettings: ['instanceAuthSettings'] as const,
  joinTargets: ['joinTargets'] as const,
  instanceProblems: ['instanceProblems'] as const,
  instanceEmailSettings: ['instanceEmailSettings'] as const,
  instanceGoogleSettings: ['instanceGoogleSettings'] as const,
  instanceOidcSettings: ['instanceOidcSettings'] as const,
  instanceTelegramSettings: ['instanceTelegramSettings'] as const,
  instanceSlackSettings: ['instanceSlackSettings'] as const,
  instanceDiscordSettings: ['instanceDiscordSettings'] as const,
  instanceProjectDefaults: ['instanceProjectDefaults'] as const,
  instanceAgentSettings: ['instanceAgentSettings'] as const,
  instanceSharingSettings: ['instanceSharingSettings'] as const,
  instanceApiDocsSettings: ['instanceApiDocsSettings'] as const,
  instanceApiKeySettings: ['instanceApiKeySettings'] as const,
  apiDocsVisibility: ['apiDocsVisibility'] as const,
  apiSpec: ['apiSpec'] as const,
  instanceEmbedSites: ['instanceEmbedSites'] as const,
  instanceEmailTemplates: ['instanceEmailTemplates'] as const,
  instanceEmailPreview: (draft: unknown) => ['instanceEmailPreview', draft] as const,
  instanceStorageSettings: ['instanceStorageSettings'] as const,
  instanceJobSettings: ['instanceJobSettings'] as const,
  systemRoles: ['systemRoles'] as const,
  // The upload limits as read by the upload UI (open to any signed-in user).
  storageSettings: ['storageSettings'] as const,
  // The running version (any signed-in user) and the upstream release check (god).
  appVersion: ['appVersion'] as const,
  // The post-upgrade screen: the running release's notes, the backup and the
  // migration report.
  whatsNew: ['whatsNew'] as const,
  updateStatus: ['updateStatus'] as const,
  releaseHistory: ['releaseHistory'] as const,
  // The bindings every client resolves from, and the god-mode editor's copy.
  hotkeySettings: ['hotkeySettings'] as const,
  instanceHotkeySettings: ['hotkeySettings', 'god'] as const,
  // The instance user directory: the list (scoped by the active filters) and one
  // account with its project access.
  instanceUsers: (filters: unknown) => ['instanceUsers', filters] as const,
  instanceUser: (userId: string) => ['instanceUser', userId] as const,
  anyInstanceUsers: ['instanceUsers'] as const,
  // The instance project directory: the list (scoped by the active filters) and one
  // project with its members.
  instanceProjects: (filters: unknown) => ['instanceProjects', filters] as const,
  instanceProject: (projectId: number) => ['instanceProject', projectId] as const,
  // The instance team directory: the list (scoped by the active filters) and one team
  // with its projects and members.
  instanceTeams: (filters: unknown) => ['instanceTeams', filters] as const,
  instanceTeam: (teamId: number) => ['instanceTeam', teamId] as const,
  instanceTeamProjects: (teamId: number, filters: unknown) =>
    ['instanceTeamProjects', teamId, filters] as const,
  instanceTeamMembers: (teamId: number, filters: unknown) =>
    ['instanceTeamMembers', teamId, filters] as const,
};
