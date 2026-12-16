import { request, uploadFile } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';
import type { PermissionAction, PermissionResource } from '@/lib/api/endpoints/roles';
import type { AvatarResponse } from '@/lib/api/endpoints/avatars';

// One member custom field an agent reacts to, with the seconds its run waits.
export interface AgentFieldTrigger {
  fieldId: number;
  delaySec: number;
}

// The same trigger as a read of an agent returns it: the field's name comes along, so
// a screen can name it without loading the project the field belongs to.
export interface AgentFieldTriggerRead extends AgentFieldTrigger {
  name: string;
}

// A project an agent works in, as its settings list them.
export interface AgentProject {
  id: number;
  key: string;
  ref: string;
  name: string;
}

// How much a reasoning model thinks before it answers. Null on an agent leaves it to
// the provider's default.
export type ReasoningEffort = 'low' | 'medium' | 'high';

// An AI agent of a team: a bot user plus its configuration. `kind` is
// 'external' (driven by an outside caller through the API) or 'internal' (run by
// the built-in runtime, so it carries provider/model/instructions/tools). Only an
// external agent has an API key: `apiKeyStart` is the non-secret prefix for display
// (null for internal), and the plaintext key is only returned once, on create and
// on regenerate.
export interface AgentForgeIdentity {
  connectionId: number;
  login: string;
}

export interface AgentForgeIdentityRead extends AgentForgeIdentity {
  provider: string;
  baseUrl: string;
}

export interface AiAgent {
  id: number;
  teamId: number;
  // The projects of the team the agent works in. One key reaches every one of them.
  projects: AgentProject[];
  userId: string;
  name: string;
  username: string;
  // The relative URL of its uploaded avatar, its user's image; null shows its initial.
  image: string | null;
  kind: 'external' | 'internal';
  // The integration_credential (kind 'llm') the model runs on, or null.
  modelCredentialId: number | null;
  model: string | null;
  instructions: string | null;
  tools: string[];
  temperature: number | null;
  reasoningEffort: ReasoningEffort | null;
  maxSteps: number | null;
  runTimeoutSec: number | null;
  memoryEnabled: boolean;
  memoryLastMessages: number | null;
  // Run triggers.
  triggerOnMention: boolean;
  triggerOnAssign: boolean;
  triggerOnReview: boolean;
  // Off gates only the chat; mentions, delegations and schedules still run the agent.
  chatEnabled: boolean;
  // The member custom fields that start a run when the agent is set into one, each
  // with the seconds its run waits before the agent may pick it up.
  fieldTriggers: AgentFieldTriggerRead[];
  // The logins the agent opens pull requests as, each on a Git connection of the team.
  forgeIdentities: AgentForgeIdentityRead[];
  // How long a delegation run waits before the agent may pick it up.
  delegationDelaySec: number;
  // The member who created the agent, and whose runs an 'owner'-scoped runner is
  // limited to; 'team' scope serves any member's runs.
  ownerUserId: string | null;
  ownerName: string | null;
  runnerScope: 'owner' | 'team';
  // When the agent's runner last polled, or null while none ever has.
  lastSeenAt: string | null;
  // Where an external agent's tasks and chat messages are sent instead of being taken
  // by a runner; null when a runner takes them.
  invocationUrl: string | null;
  createdAt: string;
  apiKeyStart: string | null;
  // The integration key of the model credential (the provider, e.g. "openai"), or
  // null when no credential is set.
  modelProvider: string | null;
  // How many actions the agent can take (always-on read-only plus granted mutating),
  // and how many skills and configured tools are enabled.
  actionCount: number;
  skillCount: number;
  toolCount: number;
  // Whether the viewer may act on the agent as a whole (edit, delete, rotate its key,
  // use its invocation secret): the api refuses a member who shares only some of its
  // projects.
  canManage: boolean;
}

// A run waits as 'pending' until a worker or a runner takes it; 'canceled' is a
// pending run ended by hand.
export type AgentRunStatus = 'pending' | 'success' | 'failed' | 'canceled';

export type AgentRunTrigger =
  | 'mention'
  | 'delegation'
  | 'field'
  | 'review'
  | 'schedule'
  | 'manual'
  | 'status'
  | 'event'
  | 'api';

// One row of an agent's autonomous run history. A run triggered on an issue references
// it; a cron schedule's run, a manual one and an API task do not.
export interface AgentRun {
  id: number;
  status: AgentRunStatus;
  executionState: 'queued' | 'running' | 'success' | 'failed' | 'canceled';
  trigger: AgentRunTrigger;
  issueId: number | null;
  issueIdentifier: string | null;
  issueTitle: string | null;
  // A run started by a mention in a document comment. The title is null for a document
  // that is private now.
  documentId: number | null;
  documentTitle: string | null;
  prompt: string;
  attempts: number;
  lastError: string | null;
  output: string | null;
  // What the last model call of the run read and wrote: absent for a run that finished
  // before this was recorded and for one whose agent reports no counts.
  contextTokens?: number;
  // When an external agent first took the run; null for one it never received.
  receivedAt: string | null;
  nextAttemptAt: string;
  createdAt: string;
}

export interface AgentRunPage {
  items: AgentRun[];
  nextCursor: number | null;
}

// One work-item tool from the server-side catalog. `key` is stored on the agent
// (grantable actions only); label/description are for the picker. `always` marks the
// read-only tools that are always granted and shown non-editable. `permission` is the
// cell of the role matrix the action's route asserts; absent when the route asks only
// for project membership.
export interface AgentTool {
  key: string;
  // One of the core's groups, or one an edition adds (`agentActionGroupIcons` of `@/cloud`).
  group: string;
  label: string;
  description: string;
  always: boolean;
  // Listed and kept on the agents that have it, and given to none.
  locked?: boolean;
  permission?: [PermissionResource, PermissionAction];
}

export interface NewAiAgentInput {
  name: string;
  username: string;
  kind: 'external' | 'internal';
  modelCredentialId?: number | null;
  model?: string | null;
  instructions?: string | null;
  tools?: string[];
  temperature?: number | null;
  reasoningEffort?: ReasoningEffort | null;
  maxSteps?: number | null;
  runTimeoutSec?: number | null;
  memoryEnabled?: boolean;
  memoryLastMessages?: number | null;
  triggerOnMention?: boolean;
  triggerOnAssign?: boolean;
  triggerOnReview?: boolean;
  chatEnabled?: boolean;
  fieldTriggers?: AgentFieldTrigger[];
  forgeIdentities?: AgentForgeIdentity[];
  delegationDelaySec?: number;
  projectIds?: number[];
  runnerScope?: 'owner' | 'team';
  invocationUrl?: string | null;
}

export interface AiAgentPatch {
  name?: string;
  username?: string;
  modelCredentialId?: number | null;
  model?: string | null;
  instructions?: string | null;
  tools?: string[];
  temperature?: number | null;
  reasoningEffort?: ReasoningEffort | null;
  maxSteps?: number | null;
  runTimeoutSec?: number | null;
  memoryEnabled?: boolean;
  memoryLastMessages?: number | null;
  triggerOnMention?: boolean;
  triggerOnAssign?: boolean;
  triggerOnReview?: boolean;
  chatEnabled?: boolean;
  fieldTriggers?: AgentFieldTrigger[];
  forgeIdentities?: AgentForgeIdentity[];
  delegationDelaySec?: number;
  projectIds?: number[];
  runnerScope?: 'owner' | 'team';
  invocationUrl?: string | null;
}

// One event of a streamed agent run (mirrors the API's AgentRunEvent). `thread` names the
// conversation the answer goes to, where the agent keeps one; `text` is a chunk of the
// answer to append; `tool-start`/`tool-end` report a capability the agent is using, so the
// UI can show what it is doing; `done` ends the run with the conversation thread id;
// `error` reports a failure that happened mid-run.
export type AgentRunEvent =
  | { type: 'thread'; threadId: string }
  | { type: 'text'; value: string }
  | { type: 'tool-start'; toolCallId: string; toolName: string; args?: string }
  // An external agent's runner sends a call's arguments after the call itself, in
  // pieces; an internal agent has them all at its start.
  | { type: 'tool-args'; toolCallId: string; delta: string }
  | { type: 'tool-end'; toolCallId: string; result?: string }
  | { type: 'done'; threadId: string | null }
  | { type: 'error'; message: string };

// AI agents: a team's bot users and their configuration. Pass projectId to list only
// the agents working in one project of the team. The plaintext key is returned only
// by create and regenerate-key, so those responses carry it alongside the agent; it
// is never part of a list/read.
export const listAiAgents = (teamId: number, projectId?: number) =>
  request<AiAgent[]>(
    `/teams/${teamId}/ai-agents${projectId != null ? `?projectId=${projectId}` : ''}`,
  );

export type AgentTriggerKind = 'mention' | 'delegation' | 'field';

// What a list of a workspace's agents is narrowed by: an agent matches any value of a filter
// and every filter given.
export interface WorkspaceAgentFilter {
  search: string | undefined;
  kinds: AiAgent['kind'][];
  triggers: AgentTriggerKind[];
  providers: string[];
  newProjects: ('on' | 'off')[];
}

export interface AgentProviderOption {
  key: string;
  label: string;
}

// The teams and projects a list of a workspace's agents keeps to: the agents of `teamIds` and
// those working in a project of `projectIds`.
export interface WorkspaceAgentPick {
  teamIds: number[];
  projectIds: number[];
}

function pickFields(pick: WorkspaceAgentPick | null): Record<string, string> {
  const fields: Record<string, string> = {};
  if (pick?.teamIds.length) fields.teamIds = pick.teamIds.join(',');
  if (pick?.projectIds.length) fields.projectIds = pick.projectIds.join(',');
  return fields;
}

// One page of the agents of the workspace's teams, as each team's agent list shows them, of the
// `pick` when one is given.
export const listWorkspaceAiAgents = (
  workspaceId: number,
  pick: WorkspaceAgentPick | null,
  filter: WorkspaceAgentFilter,
  params: PageParams,
) =>
  request<Page<AiAgent>>(
    `/workspaces/${workspaceId}/ai-agents${pageQuery(params, {
      search: filter.search,
      kind: filter.kinds.join(','),
      trigger: filter.triggers.join(','),
      provider: filter.providers.join(','),
      newProjects: filter.newProjects.join(','),
      ...pickFields(pick),
    })}`,
  );

export const listWorkspaceAgentProviders = (
  workspaceId: number,
  pick: WorkspaceAgentPick | null,
) => {
  const query = new URLSearchParams(pickFields(pick)).toString();
  return request<AgentProviderOption[]>(
    `/workspaces/${workspaceId}/ai-agents/providers/options${query ? `?${query}` : ''}`,
  );
};

// What a chat needs of an agent. The chat in a project reads it from the team's list. The
// chat on the home page reads it from GET /ai-agents, with the team and workspace that group
// agents of several teams.
export type ChatAgent = Pick<
  AiAgent,
  | 'id'
  | 'teamId'
  | 'projects'
  | 'name'
  | 'username'
  | 'image'
  | 'kind'
  | 'model'
  | 'modelProvider'
  | 'chatEnabled'
  | 'memoryEnabled'
  | 'invocationUrl'
  | 'lastSeenAt'
  | 'ownerUserId'
  | 'runnerScope'
> & { teamName?: string; workspaceId?: number; workspaceName?: string };

// An agent to chat with from the home page, chat on or not. `projects` are those where the
// caller may chat with agents, which are what the chat works in.
export type HomeChatAgent = Required<ChatAgent>;

export const listHomeChatAgents = () => request<HomeChatAgent[]>('/ai-agents');

// What the caller may do with agents outside a project: chat with them in some project, and
// create one in these teams.
export interface AgentAccess {
  chat: boolean;
  createTeamIds: number[];
}

export const getAgentAccess = () => request<AgentAccess>('/ai-agents/access');

// What a screen needs to name an agent; any member of the project reads it.
export type ProjectAgent = Pick<AiAgent, 'id' | 'name' | 'image' | 'kind' | 'model'>;

export const listProjectAgents = (projectKey: string) =>
  request<ProjectAgent[]>(`/projects/${projectKey}/ai-agents/options`);

export const listAgentTools = (teamId: number) =>
  request<AgentTool[]>(`/teams/${teamId}/ai-agents/tools`);

export const createAiAgent = (teamId: number, input: NewAiAgentInput) =>
  request<{ agent: AiAgent; apiKey: string | null }>(`/teams/${teamId}/ai-agents`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateAiAgent = (teamId: number, agentId: number, patch: AiAgentPatch) =>
  request<AiAgent>(`/teams/${teamId}/ai-agents/${agentId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const uploadAiAgentAvatar = (teamId: number, agentId: number, file: File) =>
  uploadFile<AvatarResponse>(`/teams/${teamId}/ai-agents/${agentId}/avatar`, 'POST', file);

export const removeAiAgentAvatar = (teamId: number, agentId: number) =>
  request<void>(`/teams/${teamId}/ai-agents/${agentId}/avatar`, { method: 'DELETE' });

export const regenerateAiAgentKey = (teamId: number, agentId: number) =>
  request<{ apiKey: string }>(`/teams/${teamId}/ai-agents/${agentId}/regenerate-key`, {
    method: 'POST',
  });

// How the endpoint at the invocation URL answered a test ping. `status` is null when no
// answer arrived.
export interface InvocationTestResult {
  ok: boolean;
  timedOut: boolean;
  status: number | null;
  error: string | null;
  responseBody: string | null;
  durationMs: number;
}

// The key the requests to an external agent's invocation URL are signed with. Null
// until the agent first gets a URL.
export const getInvocationSecret = (teamId: number, agentId: number) =>
  request<{ secret: string | null }>(`/teams/${teamId}/ai-agents/${agentId}/invocation-secret`);

export const rotateInvocationSecret = (teamId: number, agentId: number) =>
  request<{ secret: string }>(`/teams/${teamId}/ai-agents/${agentId}/invocation-secret`, {
    method: 'POST',
  });

export const testInvocation = (teamId: number, agentId: number) =>
  request<InvocationTestResult>(`/teams/${teamId}/ai-agents/${agentId}/invocation-test`, {
    method: 'POST',
  });

export const deleteAiAgent = (teamId: number, agentId: number) =>
  request<void>(`/teams/${teamId}/ai-agents/${agentId}`, { method: 'DELETE' });

export const listAgentRuns = (teamId: number, agentId: number, before?: number) =>
  request<AgentRunPage>(
    `/teams/${teamId}/ai-agents/${agentId}/runs?limit=25${before ? `&before=${before}` : ''}`,
  );

export interface ExternalRunEvent {
  type: string;
  toolCallId?: string;
  toolCallName?: string;
  messageId?: string;
  delta?: string;
  content?: string;
  message?: string;
}
export interface ExternalRunTrace {
  attempt: number;
  previousAttempt: number | null;
  sessionId: string | null;
  sessionUrl: string | null;
  truncated: boolean;
  events: { event: ExternalRunEvent; receivedAt: string }[];
}
export const getExternalRunTrace = (runId: number, attempt?: number) =>
  request<ExternalRunTrace | null>(
    `/agent-runs/${runId}/trace${attempt == null ? '' : `?attempt=${attempt}`}`,
  );
