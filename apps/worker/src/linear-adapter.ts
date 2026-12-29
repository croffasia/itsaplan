import { pinnedFetch } from '@repo/net';
import { resolveDownloadRedirects } from './attachment-download';
import {
  MAX_SOURCE_RESPONSE_BYTES,
  SourceRateLimitedError,
  type AttachmentDownload,
  type ImportLog,
  type Page,
  type SourceProject,
  type SourceReader,
} from './reader';
import type {
  CanonicalAttachment,
  CanonicalChecklist,
  CanonicalComment,
  CanonicalCustomField,
  CanonicalCycle,
  CanonicalInitiative,
  CanonicalIssue,
  CanonicalLabel,
  CanonicalRelation,
  CanonicalState,
  CanonicalStatusStretch,
} from './canonical';
import {
  extractLinearUploads,
  linearNextCursor,
  linearUploadUrl,
  mapLinearComments,
  mapLinearCycles,
  mapLinearIssue,
  mapLinearLabels,
  mapLinearProject,
  mapLinearRelations,
  mapLinearStates,
  mapLinearStatusHistory,
  parentOutsideScope,
  type LinearCommentNode,
  type LinearConnection,
  type LinearCycleNode,
  type LinearHistoryNode,
  type LinearIssueNode,
  type LinearLabelNode,
  type LinearProjectNode,
  type LinearRelationNode,
  type LinearScope,
  type LinearStateNode,
} from './linear-mapping';

// The SourceReader for Linear: its GraphQL API with a personal API key, sent as
// "Authorization: <key>" (no "Bearer"). docs/dev/linear-import.md has the details.

export interface LinearCredential {
  apiKey: string;
}

export const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql';
const UPLOAD_HOST = 'uploads.linear.app';
// 50 issues with their labels and links stay well inside Linear's 10,000-point
// limit for one query.
const PAGE_SIZE = 50;
const REQUEST_TIMEOUT_MS = 15_000;
// Linear's budgets refill over an hour, so no reset is honoured beyond that.
const MAX_RATE_LIMIT_WAIT_MS = 3_600_000;

const ISSUE_FIELDS = `
  id identifier number title description priority dueDate createdAt updatedAt trashed
  state { id }
  project { id }
  assignee { email }
  cycle { id }
  parent { id identifier team { id } project { id } }
  labels(first: ${PAGE_SIZE}, includeArchived: true) { nodes { id } pageInfo { hasNextPage } }
  attachments(first: ${PAGE_SIZE}, includeArchived: true) { nodes { title url } pageInfo { hasNextPage } }
`;

const STATES_QUERY = `query States($teamId: String!, $after: String) {
  team(id: $teamId) {
    connection: states(first: ${PAGE_SIZE}, after: $after, includeArchived: true) {
      nodes { id name type }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const LABELS_QUERY = `query Labels($teamId: ID!, $after: String) {
  connection: issueLabels(
    first: ${PAGE_SIZE}
    after: $after
    includeArchived: true
    filter: { or: [{ team: { id: { eq: $teamId } } }, { team: { null: true } }] }
  ) {
    nodes { id name color isGroup parent { name } }
    pageInfo { hasNextPage endCursor }
  }
}`;

const CYCLES_QUERY = `query Cycles($teamId: String!, $after: String) {
  team(id: $teamId) {
    timezone
    connection: cycles(first: ${PAGE_SIZE}, after: $after, includeArchived: true) {
      nodes { id number name startsAt endsAt description }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const PROJECTS_QUERY = `query Projects($teamId: String!, $after: String) {
  team(id: $teamId) {
    connection: projects(first: ${PAGE_SIZE}, after: $after, includeArchived: true) {
      nodes {
        id name description content
        status { type }
        lead { email }
        startDate targetDate createdAt updatedAt
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const ISSUES_QUERY = `query Issues($filter: IssueFilter!, $after: String) {
  connection: issues(
    first: ${PAGE_SIZE}
    after: $after
    filter: $filter
    includeArchived: true
    orderBy: createdAt
  ) {
    nodes { ${ISSUE_FIELDS} }
    pageInfo { hasNextPage endCursor }
  }
}`;

const ISSUE_QUERY = `query Issue($id: String!) {
  issue(id: $id) { ${ISSUE_FIELDS} }
}`;

const PROJECT_QUERY = `query Project($id: String!) {
  project(id: $id) { name url }
}`;

const TEAM_QUERY = `query Team($id: String!) {
  team(id: $id) { name key organization { urlKey } }
}`;

const RELATIONS_QUERY = `query Relations($id: String!, $after: String) {
  issue(id: $id) {
    connection: relations(first: ${PAGE_SIZE}, after: $after) {
      nodes { type relatedIssue { id } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const COMMENTS_QUERY = `query Comments($id: String!, $after: String) {
  issue(id: $id) {
    connection: comments(first: ${PAGE_SIZE}, after: $after, includeArchived: true) {
      nodes {
        id body createdAt
        parent { id }
        user { email name }
        botActor { name }
        externalUser { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

// Every entry of an issue's history, not only its state changes: Linear cannot filter them.
const HISTORY_QUERY = `query History($id: String!, $after: String) {
  issue(id: $id) {
    connection: history(first: ${PAGE_SIZE}, after: $after) {
      nodes { createdAt fromState { id } toState { id } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

interface GraphqlResponse<D> {
  data?: D | null;
  errors?: { message: string; extensions?: { code?: string } }[];
}

type ConnectionData<T> = { connection: LinearConnection<T> };
type TeamConnectionData<T> = { team: ConnectionData<T> };
type IssueConnectionData<T> = { issue: ConnectionData<T> };

const RATE_LIMIT_HEADERS = ['requests', 'complexity', 'endpoint-requests'].map((kind) => ({
  remaining: `x-ratelimit-${kind}-remaining`,
  reset: `x-ratelimit-${kind}-reset`,
}));

// Linear answers a rate-limited request with HTTP 400 and the GraphQL error code
// RATELIMITED (429 is handled the same). Its reset headers are epoch milliseconds;
// the wait runs to the latest reset of a budget that is used up, capped at an hour.
export function linearRateLimitBackoffMs(
  response: { status: number; errorCodes: string[]; headers: Headers },
  nowMs = Date.now(),
): number | null {
  if (response.status !== 429 && !response.errorCodes.includes('RATELIMITED')) return null;
  const resets = RATE_LIMIT_HEADERS.flatMap(({ remaining, reset }) => {
    const left = response.headers.get(remaining);
    const at = Number(response.headers.get(reset));
    return left !== null && Number(left) <= 0 && at > 0 ? [at] : [];
  });
  if (resets.length === 0) return 60_000;
  return Math.min(MAX_RATE_LIMIT_WAIT_MS, Math.max(1000, Math.max(...resets) - nowMs));
}

// The API key goes to Linear's own file host only, never to wherever it redirects.
export function linearUploadHeaders(
  url: string,
  apiKey: string,
): Record<string, string> | undefined {
  return new URL(url).hostname === UPLOAD_HOST ? { Authorization: apiKey } : undefined;
}

// The nested label and link connections are read as one page of 50; more would be
// silently dropped, so the import stops instead.
function assertComplete(issue: LinearIssueNode): LinearIssueNode {
  for (const name of ['labels', 'attachments'] as const) {
    if (issue[name].pageInfo?.hasNextPage) {
      throw new Error(
        `Linear issue ${issue.identifier} has more than ${PAGE_SIZE} ${name}; stopping to avoid a truncated import`,
      );
    }
  }
  return issue;
}

export class LinearReader implements SourceReader {
  // One tick's Create step reads an issue, its comments and its uploads; these keep
  // that to one request each. A reader lives for one tick.
  private readonly issueNodes = new Map<string, Promise<LinearIssueNode>>();
  private readonly commentNodes = new Map<string, Promise<LinearCommentNode[]>>();

  constructor(
    private readonly credential: LinearCredential,
    private readonly scope: LinearScope,
    private readonly fetch: typeof pinnedFetch = pinnedFetch,
    private readonly log?: ImportLog,
  ) {
    if (scope.projectFilter === 'project' && !scope.projectId) {
      throw new Error('Linear scope needs a projectId when projectFilter is "project"');
    }
  }

  // The project the job reads, or the team for all its issues or those with no project.
  async describeSource(): Promise<SourceProject> {
    if (this.scope.projectFilter === 'project') {
      const { project } = await this.graphql<{ project: { name: string; url: string } }>(
        PROJECT_QUERY,
        { id: this.scope.projectId },
      );
      return { name: project.name, url: project.url };
    }
    const { team } = await this.graphql<{
      team: { name: string; key: string; organization: { urlKey: string } };
    }>(TEAM_QUERY, { id: this.scope.teamId });
    const workspace = encodeURIComponent(team.organization.urlKey);
    return {
      name: team.name,
      url: `https://linear.app/${workspace}/team/${encodeURIComponent(team.key)}/all`,
    };
  }

  async listStates(): Promise<CanonicalState[]> {
    const nodes = await this.paginate<LinearStateNode, TeamConnectionData<LinearStateNode>>(
      STATES_QUERY,
      { teamId: this.scope.teamId },
      (data) => data.team.connection,
    );
    return mapLinearStates(nodes);
  }

  async listLabels(): Promise<CanonicalLabel[]> {
    const nodes = await this.paginate<LinearLabelNode, ConnectionData<LinearLabelNode>>(
      LABELS_QUERY,
      { teamId: this.scope.teamId },
      (data) => data.connection,
    );
    return mapLinearLabels(nodes);
  }

  async listCycles(): Promise<CanonicalCycle[]> {
    let timezone = 'UTC';
    const nodes = await this.paginate<
      LinearCycleNode,
      { team: ConnectionData<LinearCycleNode> & { timezone: string } }
    >(CYCLES_QUERY, { teamId: this.scope.teamId }, ({ team }) => {
      timezone = team.timezone;
      return team.connection;
    });
    return mapLinearCycles(nodes, timezone);
  }

  async listCustomFields(): Promise<CanonicalCustomField[]> {
    return [];
  }

  // Each Linear project of the job's scope becomes an initiative.
  async listInitiatives(): Promise<CanonicalInitiative[]> {
    if (this.scope.projectFilter === 'none') return [];
    const nodes = await this.paginate<LinearProjectNode, TeamConnectionData<LinearProjectNode>>(
      PROJECTS_QUERY,
      { teamId: this.scope.teamId },
      (data) => data.team.connection,
    );
    const kept =
      this.scope.projectFilter === 'all'
        ? nodes
        : nodes.filter((node) => node.id === this.scope.projectId);
    return kept.map(mapLinearProject);
  }

  async listIssues(cursor: string | null): Promise<Page<CanonicalIssue>> {
    const filter: Record<string, unknown> = { team: { id: { eq: this.scope.teamId } } };
    if (this.scope.projectFilter === 'none') filter.project = { null: true };
    if (this.scope.projectFilter === 'project')
      filter.project = { id: { eq: this.scope.projectId } };
    const data = await this.graphql<ConnectionData<LinearIssueNode>>(ISSUES_QUERY, {
      filter,
      after: cursor,
    });
    // includeArchived also returns issues in Linear's trash, which are deleted there.
    const kept = data.connection.nodes.filter((node) => !node.trashed);
    // Discover reads each page once, so a line here counts the issues.
    for (const node of kept) {
      if (parentOutsideScope(node, this.scope)) {
        this.log?.warn(
          `An issue's parent is not in this import: the issue comes without a parent, and its description names the parent in Linear.`,
        );
      }
    }
    return {
      items: kept.map((node) => mapLinearIssue(assertComplete(node), this.scope)),
      cursor: linearNextCursor(data.connection.pageInfo),
    };
  }

  async getIssue(sourceId: string): Promise<CanonicalIssue> {
    return mapLinearIssue(await this.issueNode(sourceId), this.scope);
  }

  async listIssueRelations(issueSourceId: string): Promise<CanonicalRelation[]> {
    const nodes = await this.paginate<LinearRelationNode, IssueConnectionData<LinearRelationNode>>(
      RELATIONS_QUERY,
      { id: issueSourceId },
      (data) => data.issue.connection,
    );
    return mapLinearRelations(issueSourceId, nodes);
  }

  async listIssueComments(issueSourceId: string): Promise<CanonicalComment[]> {
    return mapLinearComments(await this.commentNodesOf(issueSourceId));
  }

  async listIssueStatusHistory(issueSourceId: string): Promise<CanonicalStatusStretch[]> {
    const [issue, nodes] = await Promise.all([
      this.issueNode(issueSourceId),
      this.paginate<LinearHistoryNode, IssueConnectionData<LinearHistoryNode>>(
        HISTORY_QUERY,
        { id: issueSourceId },
        (data) => data.issue.connection,
      ),
    ]);
    return mapLinearStatusHistory(issue.createdAt, nodes);
  }

  async listIssueAttachments(issueSourceId: string): Promise<CanonicalAttachment[]> {
    const [issue, comments] = await Promise.all([
      this.issueNode(issueSourceId),
      this.commentNodesOf(issueSourceId),
    ]);
    const bodies = mapLinearComments(comments).map((c) => c.bodyMarkdown);
    return extractLinearUploads(
      issueSourceId,
      [issue.description, ...bodies],
      issue.attachments.nodes,
    );
  }

  async listIssueChecklists(): Promise<CanonicalChecklist[]> {
    return [];
  }

  // uploads.linear.app needs the API key; it serves the file or redirects to signed storage.
  async resolveAttachmentDownload(
    issueSourceId: string,
    attachmentSourceId: string,
  ): Promise<AttachmentDownload> {
    return resolveDownloadRedirects(
      linearUploadUrl(issueSourceId, attachmentSourceId),
      {
        source: 'Linear',
        headersFor: (url) => linearUploadHeaders(url, this.credential.apiKey),
        rateLimitWaitMs: 60_000,
      },
      this.fetch,
    );
  }

  private issueNode(id: string): Promise<LinearIssueNode> {
    let node = this.issueNodes.get(id);
    if (!node) {
      node = this.graphql<{ issue: LinearIssueNode }>(ISSUE_QUERY, { id }).then((d) =>
        assertComplete(d.issue),
      );
      this.issueNodes.set(id, node);
    }
    return node;
  }

  private commentNodesOf(id: string): Promise<LinearCommentNode[]> {
    let nodes = this.commentNodes.get(id);
    if (!nodes) {
      nodes = this.paginate<LinearCommentNode, IssueConnectionData<LinearCommentNode>>(
        COMMENTS_QUERY,
        { id },
        (data) => data.issue.connection,
      );
      this.commentNodes.set(id, nodes);
    }
    return nodes;
  }

  private async paginate<T, D>(
    query: string,
    variables: Record<string, unknown>,
    connectionOf: (data: D) => LinearConnection<T>,
  ): Promise<T[]> {
    const all: T[] = [];
    let after: string | null = null;
    do {
      const connection = connectionOf(await this.graphql<D>(query, { ...variables, after }));
      all.push(...connection.nodes);
      after = linearNextCursor(connection.pageInfo);
    } while (after !== null);
    return all;
  }

  private async graphql<D>(query: string, variables: Record<string, unknown>): Promise<D> {
    const res = await this.fetch(LINEAR_GRAPHQL_URL, {
      method: 'POST',
      headers: { Authorization: this.credential.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      timeoutMs: REQUEST_TIMEOUT_MS,
      maxBytes: MAX_SOURCE_RESPONSE_BYTES,
    });
    const body = (await res.json().catch(() => ({}))) as GraphqlResponse<D>;
    const errors = body.errors ?? [];
    const backoff = linearRateLimitBackoffMs({
      status: res.status,
      errorCodes: errors.map((e) => e.extensions?.code ?? ''),
      headers: res.headers,
    });
    if (backoff !== null) throw new SourceRateLimitedError(backoff, 'Linear rate limit reached');
    // Every query here is named ("query Issues(...)"), and the name says what was read.
    const name = /^query (\w+)/.exec(query)?.[1] ?? 'query';
    if (errors.length > 0) throw new Error(`Linear request ${name} failed: ${errors[0]!.message}`);
    if (!res.ok || !body.data) throw new Error(`Linear request ${name} failed: HTTP ${res.status}`);
    return body.data;
  }
}
