import type { InboxScope } from '@/lib/api/endpoints/notifications';

// Names of the change-marker scopes a screen can watch, mirroring the kinds the
// API accepts on GET /sync/rev. The inbox is asked for by project, or for every
// project and page at once — the server answers with the session user's own, so the user id
// never appears here. Any other inbox watches every one.
export const revScope = {
  runnerQueue: 'runnerQueue:1',
  agentRuns: (projectId: number) => `agentRuns:${projectId}`,
  board: (projectId: number) => `board:${projectId}`,
  issue: (issueId: number) => `issue:${issueId}`,
  internalComments: (projectId: number) => `internalComments:${projectId}`,
  initiative: (initiativeId: number) => `initiative:${initiativeId}`,
  inbox: (scope: InboxScope) =>
    'projectIds' in scope && scope.projectIds.length === 1 && !scope.teamIds?.length
      ? `inbox:${scope.projectIds[0]}`
      : 'inbox:all',
  inboxAll: 'inbox:all',
  // The session user's requests to join workspaces.
  joinRequests: 'joinRequests:1',
  // The actions of agents that wait for approval, in every team of the session user.
  approvals: 'approvals:1',
  documents: (projectId: number) => `documents:${projectId}`,
  teamDocuments: (teamId: number) => `teamDocuments:${teamId}`,
  workspaceDocuments: (workspaceId: number) => `workspaceDocuments:${workspaceId}`,
};
