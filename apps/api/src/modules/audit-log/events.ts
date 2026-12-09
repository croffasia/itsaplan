// The requests the audit log records: the route as declared, with its method, and the action
// it is written as. A route not listed here is not recorded. Issue, document and comment edits
// are left out: an issue keeps its own history.
//
// `scope` says which path parameter names the place the action happened in, which gives the
// workspace an entry belongs to and the name it is shown with. A route under none of them, such
// as a god mode setting, is an instance event.
export type AuditScope = 'workspace' | 'team' | 'project' | 'webhook' | 'action' | 'instance';

export interface AuditRoute {
  action: string;
  scope: AuditScope;
  // The body fields worth keeping, by name. Their values are kept only where `keep` names
  // them, so a secret in a body never reaches the log.
  keep?: string[];
}

const routes: Record<string, AuditRoute> = {
  // workspaces
  'POST /workspaces': { action: 'workspace.created', scope: 'instance', keep: ['name'] },
  'PATCH /workspaces/:workspaceId': { action: 'workspace.updated', scope: 'workspace' },
  'DELETE /workspaces/:workspaceId': { action: 'workspace.deleted', scope: 'workspace' },
  'POST /workspaces/:workspaceId/managers': { action: 'workspace.admin.added', scope: 'workspace' },
  'DELETE /workspaces/:workspaceId/managers/:userId': {
    action: 'workspace.admin.removed',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/mattermost': {
    action: 'workspace.mattermost.connected',
    scope: 'workspace',
    keep: ['serverUrl', 'matchByEmail'],
  },
  'DELETE /workspaces/:workspaceId/mattermost': {
    action: 'workspace.mattermost.disconnected',
    scope: 'workspace',
  },
  'POST /workspaces/:workspaceId/mattermost/links': {
    action: 'workspace.mattermost.channel_linked',
    scope: 'workspace',
    keep: ['projectId', 'channelId', 'events'],
  },
  'PATCH /workspaces/:workspaceId/mattermost/links/:linkId': {
    action: 'workspace.mattermost.channel_link_updated',
    scope: 'workspace',
    keep: ['events'],
  },
  'DELETE /workspaces/:workspaceId/mattermost/links/:linkId': {
    action: 'workspace.mattermost.channel_unlinked',
    scope: 'workspace',
  },
  'PATCH /workspaces/:workspaceId/scim': { action: 'workspace.scim.updated', scope: 'workspace' },
  'POST /workspaces/:workspaceId/scim/token': {
    action: 'workspace.scim.token_created',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/scim/groups/:groupId/mappings': {
    action: 'workspace.scim.mappings_changed',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/slack-settings': {
    action: 'workspace.slack.updated',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/discord-settings': {
    action: 'workspace.discord.updated',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/agent-budgets': {
    action: 'workspace.ai_budgets.updated',
    scope: 'workspace',
  },
  'PUT /workspaces/:workspaceId/model-prices': {
    action: 'workspace.model_prices.updated',
    scope: 'workspace',
  },
  'DELETE /workspaces/:workspaceId/model-prices/:priceId': {
    action: 'workspace.model_prices.updated',
    scope: 'workspace',
  },

  // teams
  'POST /teams': { action: 'team.created', scope: 'instance', keep: ['name', 'workspaceId'] },
  'PATCH /teams/:teamId': { action: 'team.updated', scope: 'team' },
  'DELETE /teams/:teamId': { action: 'team.deleted', scope: 'team' },
  'PATCH /teams/:teamId/mcp': { action: 'team.mcp.updated', scope: 'team', keep: ['enabled'] },
  'PATCH /teams/:teamId/members/:userId': {
    action: 'team.member.role_changed',
    scope: 'team',
    keep: ['role'],
  },
  'DELETE /teams/:teamId/members/:userId': { action: 'team.member.removed', scope: 'team' },
  'POST /teams/:teamId/leave': { action: 'team.member.left', scope: 'team' },
  'POST /teams/:teamId/invites': {
    action: 'team.invite.created',
    scope: 'team',
    keep: ['email', 'role'],
  },
  'DELETE /teams/:teamId/invites/:inviteId': { action: 'team.invite.revoked', scope: 'team' },
  'POST /teams/:teamId/roles': { action: 'team.role.created', scope: 'team', keep: ['name'] },
  'PATCH /teams/:teamId/roles/:roleId': { action: 'team.role.updated', scope: 'team' },
  'DELETE /teams/:teamId/roles/:roleId': { action: 'team.role.deleted', scope: 'team' },
  'POST /teams/:teamId/projects': {
    action: 'project.created',
    scope: 'team',
    keep: ['key', 'name'],
  },
  'DELETE /teams/:teamId/projects/:projectId': { action: 'project.deleted', scope: 'team' },
  'POST /teams/:teamId/projects/:projectId/archive': { action: 'project.archived', scope: 'team' },
  'POST /teams/:teamId/projects/:projectId/restore': { action: 'project.restored', scope: 'team' },
  'POST /teams/:teamId/ai-agents': {
    action: 'agent.created',
    scope: 'team',
    keep: ['name', 'kind'],
  },
  'PATCH /teams/:teamId/ai-agents/:agentId': { action: 'agent.updated', scope: 'team' },
  'DELETE /teams/:teamId/ai-agents/:agentId': { action: 'agent.deleted', scope: 'team' },
  'POST /teams/:teamId/ai-agents/:agentId/regenerate-key': {
    action: 'agent.key_regenerated',
    scope: 'team',
  },
  'POST /teams/:teamId/ai-agents/:agentId/invocation-secret': {
    action: 'agent.invocation_secret_created',
    scope: 'team',
  },
  'PUT /teams/:teamId/ai-agents/:agentId/projects': {
    action: 'agent.projects_changed',
    scope: 'team',
  },
  'POST /teams/:teamId/integrations': {
    action: 'integration.created',
    scope: 'team',
    keep: ['integrationKey', 'label'],
  },
  'PATCH /teams/:teamId/integrations/:credentialId': {
    action: 'integration.updated',
    scope: 'team',
  },
  'DELETE /teams/:teamId/integrations/:credentialId': {
    action: 'integration.deleted',
    scope: 'team',
  },
  'POST /teams/:teamId/settings/git/connections': {
    action: 'git.connection.created',
    scope: 'team',
    keep: ['provider'],
  },
  'DELETE /teams/:teamId/settings/git/connections/:connectionId': {
    action: 'git.connection.deleted',
    scope: 'team',
  },
  'POST /teams/:teamId/agent-tools': { action: 'agent_tool.created', scope: 'team' },
  'DELETE /teams/:teamId/agent-tools/:agentToolId': { action: 'agent_tool.deleted', scope: 'team' },
  'POST /teams/:teamId/http-tools': { action: 'http_tool.created', scope: 'team', keep: ['name'] },
  'PATCH /teams/:teamId/http-tools/:agentToolId': { action: 'http_tool.updated', scope: 'team' },

  // projects
  'PATCH /projects/:projectKey': { action: 'project.updated', scope: 'project' },
  'DELETE /projects/:projectKey': { action: 'project.deleted', scope: 'project' },
  'PATCH /projects/:projectKey/settings': { action: 'project.settings.updated', scope: 'project' },
  'PATCH /projects/:projectKey/settings/git': {
    action: 'project.git.updated',
    scope: 'project',
  },
  'POST /projects/:projectKey/settings/git/secret': {
    action: 'project.git.secret_created',
    scope: 'project',
  },
  'POST /projects/:projectKey/members': {
    action: 'project.member.added',
    scope: 'project',
    keep: ['userId', 'role'],
  },
  'PATCH /projects/:projectKey/members/:userId': {
    action: 'project.member.role_changed',
    scope: 'project',
    keep: ['role', 'roleId'],
  },
  'DELETE /projects/:projectKey/members/:userId': {
    action: 'project.member.removed',
    scope: 'project',
  },
  'POST /projects/:projectKey/invites': {
    action: 'project.invite.created',
    scope: 'project',
    keep: ['email', 'role', 'roleId'],
  },
  'DELETE /projects/:projectKey/invites/:inviteId': {
    action: 'project.invite.revoked',
    scope: 'project',
  },
  'DELETE /projects/:projectKey/shares': { action: 'project.shares.revoked', scope: 'project' },
  'POST /projects/:projectKey/webhooks': {
    action: 'webhook.created',
    scope: 'project',
    keep: ['events'],
  },
  'PATCH /webhooks/:webhookId': { action: 'webhook.updated', scope: 'webhook' },
  'DELETE /webhooks/:webhookId': { action: 'webhook.deleted', scope: 'webhook' },
  'POST /webhooks/:webhookId/secret': { action: 'webhook.secret_created', scope: 'webhook' },
  'POST /projects/:projectKey/actions': { action: 'action.created', scope: 'project' },
  'PATCH /actions/:actionId': { action: 'action.updated', scope: 'action' },
  'DELETE /actions/:actionId': { action: 'action.deleted', scope: 'action' },
  'POST /projects/:projectKey/agent-workflows': {
    action: 'workflow.created',
    scope: 'project',
    keep: ['name'],
  },
  'PATCH /projects/:projectKey/agent-workflows/:workflowId': {
    action: 'workflow.updated',
    scope: 'project',
    keep: ['status'],
  },
  'DELETE /projects/:projectKey/agent-workflows/:workflowId': {
    action: 'workflow.deleted',
    scope: 'project',
  },
  'POST /projects/:projectKey/agent-schedules': {
    action: 'schedule.created',
    scope: 'project',
    keep: ['name'],
  },
  'PATCH /projects/:projectKey/agent-schedules/:scheduleId': {
    action: 'schedule.updated',
    scope: 'project',
    keep: ['status'],
  },
  'DELETE /projects/:projectKey/agent-schedules/:scheduleId': {
    action: 'schedule.deleted',
    scope: 'project',
  },
  'POST /projects/:projectKey/documents/:documentId/access': {
    action: 'document.access_changed',
    scope: 'project',
    keep: ['isPrivate'],
  },
  'POST /projects/:projectKey/documents/:documentId/ownership': {
    action: 'document.ownership_transferred',
    scope: 'project',
  },

  // invites by token
  'POST /invites/:token/accept': { action: 'invite.accepted', scope: 'instance' },

  // god mode
  'PUT /god/auth-settings': { action: 'instance.auth_settings.updated', scope: 'instance' },
  'PUT /god/oidc-settings': { action: 'instance.oidc.updated', scope: 'instance' },
  'PUT /god/google-settings': { action: 'instance.google.updated', scope: 'instance' },
  'PUT /god/email-settings': { action: 'instance.email.updated', scope: 'instance' },
  'PUT /god/storage-settings': { action: 'instance.storage.updated', scope: 'instance' },
  'PUT /god/sharing-settings': { action: 'instance.sharing.updated', scope: 'instance' },
  'PUT /god/api-key-settings': { action: 'instance.api_keys.updated', scope: 'instance' },
  'PUT /god/agent-settings': { action: 'instance.agents.updated', scope: 'instance' },
  'PUT /god/slack-settings': { action: 'instance.slack.updated', scope: 'instance' },
  'PUT /god/discord-settings': { action: 'instance.discord.updated', scope: 'instance' },
  'PUT /god/telegram-settings': { action: 'instance.telegram.updated', scope: 'instance' },
  'PUT /god/embed-sites': { action: 'instance.embed_sites.updated', scope: 'instance' },
  'PUT /god/audit-log-settings': {
    action: 'instance.audit_log.updated',
    scope: 'instance',
    keep: ['retentionDays'],
  },
  'PUT /god/mattermost': {
    action: 'instance.mattermost.updated',
    scope: 'instance',
    keep: ['serverUrl', 'matchByEmail'],
  },
  'DELETE /god/mattermost': { action: 'instance.mattermost.removed', scope: 'instance' },
  'PATCH /god/scim': { action: 'instance.scim.updated', scope: 'instance' },
  'POST /god/scim/token': { action: 'instance.scim.token_created', scope: 'instance' },
  'POST /god/roles': { action: 'instance.role.created', scope: 'instance', keep: ['name'] },
  'PATCH /god/roles/:roleId': { action: 'instance.role.updated', scope: 'instance' },
  'DELETE /god/roles/:roleId': { action: 'instance.role.deleted', scope: 'instance' },
  'DELETE /god/users/:userId': { action: 'user.deleted', scope: 'instance' },
  'POST /god/users/:userId/deactivate': { action: 'user.deactivated', scope: 'instance' },
  'POST /god/users/:userId/reactivate': { action: 'user.reactivated', scope: 'instance' },
  'POST /god/users/:userId/verify-email': { action: 'user.email_verified', scope: 'instance' },
};

export function auditRoute(method: string, route: string): AuditRoute | undefined {
  return routes[`${method} ${route}`];
}
