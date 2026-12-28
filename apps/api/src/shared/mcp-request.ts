// Marks a request as originating from an MCP tool call. The MCP endpoint runs each
// tool as an in-process loopback request against the real route (see
// mcp/dispatch.ts); it sets this header so access guards can tell an MCP call from
// a normal web/API call and enforce the per-project MCP toggle only on the former.
// A direct caller could forge the header, but doing so only makes the guard treat
// the request as MCP and thus deny MCP-disabled projects — it can add the
// restriction, never remove it, so it is safe to trust.
export const MCP_LOOPBACK_HEADER = 'x-mcp-loopback';

// The projects an internal agent's run works in, comma-separated, set on each tool call it
// dispatches: one for a run or a chat inside a project, several for a chat on the home
// page. A route refuses any other project. Like the loopback header, a forged value can
// only narrow what the caller reaches.
export const AGENT_PROJECT_HEADER = 'x-agent-project';

const oauthTokens = new WeakMap<Request, string>();
const clientRequests = new WeakMap<Request, Request>();
const workedProjects = new WeakMap<Headers, Set<number>>();
const actingUsers = new WeakMap<Request, string>();

// True when the request came from an MCP tool dispatch.
export function isMcpRequest(headers: Headers): boolean {
  return headers.get(MCP_LOOPBACK_HEADER) === '1';
}

// The projects the request is bound to, or null when it carries none or no valid id.
export function boundProjectIds(headers: Headers): number[] | null {
  const ids = (headers.get(AGENT_PROJECT_HEADER) ?? '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);
  return ids.length > 0 ? ids : null;
}

// Notes the projects a request of an internal agent's run worked in: the cost of a chat
// across several projects is split between those it worked in (see route-tools.ts). A
// request of no run notes nothing.
export function noteWorkedProjects(headers: Headers, projectIds: number[]): void {
  if (boundProjectIds(headers) == null || projectIds.length === 0) return;
  const worked = workedProjects.get(headers) ?? new Set<number>();
  for (const id of projectIds) worked.add(id);
  workedProjects.set(headers, worked);
}

export function workedProjectsOf(headers: Headers): number[] {
  return [...(workedProjects.get(headers) ?? [])];
}

export function setMcpOAuthToken(request: Request, token: string): void {
  oauthTokens.set(request, token);
}

export function getMcpOAuthToken(request: Request): string | undefined {
  return oauthTokens.get(request);
}

// A dispatched request has no client address or device; the request that reached POST /mcp
// has them. Like the OAuth token, this link is not in a header, so a client cannot set it.
export function setMcpClientRequest(request: Request, client: Request): void {
  clientRequests.set(request, client);
}

export function getMcpClientRequest(request: Request): Request | undefined {
  return clientRequests.get(request);
}

// The agent whose approved call the api carries out itself (agents/approvals/decide.ts): the
// api has no key of an external agent, only its hash. Like the links above, no client can set it.
export function setActingUser(request: Request, userId: string): void {
  actingUsers.set(request, userId);
}

export function getActingUser(request: Request): string | undefined {
  return actingUsers.get(request);
}
