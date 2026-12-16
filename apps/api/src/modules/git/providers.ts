import { createHmac, timingSafeEqual } from 'node:crypto';

// The provider adapters behind the one inbound webhook receiver. An adapter
// recognises a delivery by its headers, verifies it with the credential its
// platform sends, and normalizes pull request, CI and issue events for the handler.

export const GIT_PROVIDER_KEYS = ['github', 'gitlab', 'gitea', 'forgejo', 'bitbucket'] as const;
export type GitProviderKey = (typeof GIT_PROVIDER_KEYS)[number];

export const PROVIDER_LABEL: Record<GitProviderKey, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  gitea: 'Gitea',
  forgejo: 'Forgejo',
  bitbucket: 'Bitbucket',
};

// Where a delivery came from: the host, its name, and the account whose action sent it.
export interface DeliveryOrigin {
  key: GitProviderKey;
  label: string;
  sender: string | null;
}

// A source of activity entries an extension of the api adds, such as a public form: its key
// in `issue_activity.actor_source`, and its name in text that shows no icon.
export interface ActorSourceDefinition {
  key: string;
  label: string;
}

let extensionSources: ActorSourceDefinition[] = [];

// Replaces the sources an extension adds. An entry of a source taken away keeps it, and shows
// its author's name alone. A key a repository host or another source has throws.
export function setActorSources(next: ActorSourceDefinition[] = []): void {
  const taken = new Set<string>(GIT_PROVIDER_KEYS);
  for (const one of next) {
    if (taken.has(one.key)) throw new Error(`Actor source '${one.key}' is taken`);
    taken.add(one.key);
  }
  extensionSources = next;
}

function sourceLabel(source: string): string | undefined {
  return (
    PROVIDER_LABEL[source as GitProviderKey] ??
    extensionSources.find((one) => one.key === source)?.label
  );
}

export function isActorSource(source: string): boolean {
  return sourceLabel(source) !== undefined;
}

// An activity entry's actor as one line of text, for places that show no source icon:
// "octocat (GitHub)".
export function actorText(name: string | null, source: string | null): string | null {
  const where = source ? sourceLabel(source) : undefined;
  return name && where && name !== where ? `${name} (${where})` : name;
}

// The activity actor for an account on the host, or the host itself when there is none.
export function hostActor(
  name: string | null,
  origin: Pick<DeliveryOrigin, 'key' | 'label'>,
): { system: string; source: GitProviderKey } {
  return { system: name ?? origin.label, source: origin.key };
}

export type PullRequestState = 'open' | 'merged' | 'closed';
export type PipelineStatus = 'pending' | 'running' | 'success' | 'failed' | 'canceled' | 'skipped';

// A pull request delivery in provider-neutral form. `defaultBranch` is null when
// the payload does not carry it, which turns off the merged-into-default-branch
// check for that delivery.
export interface PullRequestEvent {
  kind: 'pull_request';
  action: 'opened' | 'updated' | 'merged' | 'closed';
  number: number;
  title: string;
  body: string;
  url: string | null;
  repo: string;
  sourceBranch: string | null;
  targetBranch: string;
  headSha: string | null;
  defaultBranch: string | null;
  draft: boolean;
}

export interface BranchEvent {
  kind: 'branch';
  action: 'created' | 'deleted';
  repo: string;
  branch: string;
  url: string | null;
  headSha: string | null;
  defaultBranch: string | null;
}

export interface PipelineEvent {
  kind: 'pipeline';
  repo: string;
  pullRequestNumber: number | null;
  headSha: string | null;
  status: PipelineStatus;
  url: string | null;
}

export interface CheckEvent {
  kind: 'check';
  repo: string;
  pullRequestNumbers: number[];
  headSha: string;
  externalId: string;
  appId: string;
  name: string;
  status: PipelineStatus;
  url: string | null;
}

// A review submitted on a pull request: who reviewed, what they decided, and who
// opened the pull request on the host.
export type PullRequestReviewState = 'approved' | 'changes_requested' | 'commented';

export interface PullRequestReviewEvent {
  kind: 'pull_request_review';
  repo: string;
  number: number;
  url: string | null;
  state: PullRequestReviewState;
  body: string;
  reviewer: string;
  author: string | null;
}

// A repository issue as it stands after the change a delivery reports. The sync applies
// the whole state, so every action that changes something becomes 'updated'.
export interface IssueSnapshot {
  number: number;
  title: string;
  body: string;
  url: string | null;
  state: 'open' | 'closed';
  // Only GitHub says why an issue was closed; 'not_planned' maps to a canceled column.
  stateReason: 'completed' | 'not_planned' | null;
  labels: string[];
  author: string | null;
}

export type IssueField = 'title' | 'body' | 'labels' | 'state';

export interface IssueEvent extends IssueSnapshot {
  kind: 'issue';
  action: 'opened' | 'updated';
  repo: string;
  // The fields this change touched. Only those are copied, so an edit made here to a
  // field the repository did not change is kept.
  changed: IssueField[];
}

export interface IssueCommentEvent {
  kind: 'issue_comment';
  action: 'created' | 'edited' | 'deleted';
  repo: string;
  number: number;
  id: string;
  // Empty on a deleted comment.
  body: string;
  author: string | null;
  authorId: string | null;
}

export type GitEvent =
  | PullRequestEvent
  | PullRequestReviewEvent
  | BranchEvent
  | PipelineEvent
  | CheckEvent
  | IssueEvent
  | IssueCommentEvent;

export type DeliveryHeaders = Record<string, string | undefined>;

export interface GitProvider {
  key(headers: DeliveryHeaders): GitProviderKey;
  // The actor of the activity entry the delivery creates. Gitea and Forgejo share
  // an adapter, so the name comes from the headers rather than a fixed string.
  label(headers: DeliveryHeaders): string;
  matches(headers: DeliveryHeaders): boolean;
  verify(secret: string, rawBody: string, headers: DeliveryHeaders): boolean;
  deliveryId(headers: DeliveryHeaders): string | undefined;
  // The repository the delivery came from, recorded as telemetry for any event.
  repo(payload: unknown): string | undefined;
  // The account whose action sent the delivery, null when the payload names none.
  sender(payload: unknown): string | null;
  // Bitbucket reports every branch one push created or deleted in a single delivery.
  parse(payload: unknown, headers: DeliveryHeaders): GitEvent[];
}

// A parser for a host that sends one event per delivery.
function single(
  parse: (payload: unknown, headers: DeliveryHeaders) => GitEvent | null,
): GitProvider['parse'] {
  return (payload, headers) => {
    const event = parse(payload, headers);
    return event ? [event] : [];
  };
}

// An HMAC-SHA256 hex digest of the raw body, with or without the "sha256=" prefix
// the platform may put in front of it.
function hmacValid(secret: string, rawBody: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const hex = signature.startsWith('sha256=') ? signature.slice('sha256='.length) : signature;
  const given = Buffer.from(hex, 'hex');
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// A shared token sent as-is, which is how GitLab authenticates a delivery.
function tokenValid(secret: string, token: string | undefined): boolean {
  if (token == null) return false;
  const given = Buffer.from(token);
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// The pull request URL is rendered as a link in the activity feed. Only http(s)
// passes, so a crafted delivery cannot plant a javascript: href; anything else
// becomes null and the entry carries no link.
function httpUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol) ? url : null;
  } catch {
    return null;
  }
}

function refPath(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
}

// The slice of a GitHub pull_request payload the adapters read. Gitea and Forgejo
// send the same shape.
interface GithubPayload {
  action?: string;
  ref?: string;
  ref_type?: string;
  sha?: string;
  master_branch?: string;
  pull_request?: {
    number?: number;
    title?: string;
    body?: string | null;
    html_url?: string;
    merged?: boolean;
    draft?: boolean;
    base?: { ref?: string };
    head?: { ref?: string; sha?: string };
    user?: { login?: string };
  };
  // GitHub sends state, body and user; Gitea and Forgejo send type and content, with
  // the reviewer as the sender.
  review?: {
    state?: string;
    body?: string | null;
    html_url?: string;
    user?: { login?: string };
    type?: string;
    content?: string | null;
  };
  check_run?: {
    id?: number;
    name?: string;
    status?: string;
    conclusion?: string | null;
    head_sha?: string;
    html_url?: string;
    details_url?: string | null;
    pull_requests?: { number?: number }[];
    app?: { id?: number };
  };
  repository?: { full_name?: string; default_branch?: string; html_url?: string };
  issue?: GithubIssue;
  comment?: { id?: number; body?: string | null; user?: { id?: number; login?: string } };
  // Gitea and Forgejo send comments on pull requests as issue_comment too.
  is_pull?: boolean;
  sender?: { login?: string };
  changes?: { title?: unknown; body?: unknown };
}

// An issue in a GitHub, Gitea or Forgejo payload or API answer; the shapes match.
interface GithubIssue {
  number?: number;
  title?: string;
  body?: string | null;
  html_url?: string;
  state?: string;
  state_reason?: string | null;
  labels?: ({ name?: string } | string)[];
  user?: { login?: string };
  // Set on a pull request, which both hosts also list among issues.
  pull_request?: unknown;
}

export function githubIssueSnapshot(value: unknown): IssueSnapshot | null {
  const issue = value as GithubIssue | null | undefined;
  if (!issue?.number || issue.pull_request) return null;
  const closed = issue.state === 'closed';
  return {
    number: issue.number,
    title: issue.title ?? '',
    body: issue.body ?? '',
    url: httpUrl(issue.html_url),
    state: closed ? 'closed' : 'open',
    stateReason: !closed
      ? null
      : issue.state_reason === 'not_planned'
        ? 'not_planned'
        : 'completed',
    labels: labelNames((issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l?.name))),
    author: issue.user?.login ?? null,
  };
}

function labelNames(names: (string | undefined)[]): string[] {
  return [...new Set(names.filter((name): name is string => !!name))];
}

const ALL_ISSUE_FIELDS: IssueField[] = ['title', 'body', 'labels', 'state'];

// GitHub names the label changes labeled and unlabeled, Gitea and Forgejo
// label_updated and label_cleared.
function githubIssueChanges(
  action: string | undefined,
  changes: GithubPayload['changes'],
): IssueField[] | null {
  if (action === 'opened') return ALL_ISSUE_FIELDS;
  if (action === 'closed' || action === 'reopened') return ['state'];
  if (['labeled', 'unlabeled', 'label_updated', 'label_cleared'].includes(action ?? ''))
    return ['labels'];
  if (action !== 'edited') return null;
  const fields: IssueField[] = [];
  if (changes?.title) fields.push('title');
  if (changes?.body) fields.push('body');
  return fields.length > 0 ? fields : ['title', 'body'];
}

function parseGithubIssue(payload: unknown): IssueEvent | null {
  const { action, issue, repository, changes } = payload as GithubPayload;
  const snapshot = githubIssueSnapshot(issue);
  const changed = githubIssueChanges(action, changes);
  if (!snapshot || !changed || !repository?.full_name) return null;
  return {
    kind: 'issue',
    action: action === 'opened' ? 'opened' : 'updated',
    repo: repository.full_name,
    changed,
    ...snapshot,
    // Forgejo sends label_cleared with the issue as it was before the labels went.
    ...(action === 'label_cleared' ? { labels: [] } : {}),
  };
}

const COMMENT_ACTIONS = ['created', 'edited', 'deleted'] as const;

function parseGithubIssueComment(payload: unknown): IssueCommentEvent | null {
  const { action, issue, comment, repository, is_pull: isPull } = payload as GithubPayload;
  const commentAction = COMMENT_ACTIONS.find((known) => known === action);
  if (!commentAction || isPull || issue?.pull_request || !issue?.number) return null;
  if (!comment?.id || !repository?.full_name) return null;
  if (commentAction !== 'deleted' && !comment.body) return null;
  return {
    kind: 'issue_comment',
    action: commentAction,
    repo: repository.full_name,
    number: issue.number,
    id: String(comment.id),
    body: comment.body ?? '',
    author: comment.user?.login ?? null,
    authorId: comment.user?.id ? String(comment.user.id) : null,
  };
}

function githubRepo(payload: unknown): string | undefined {
  return (payload as GithubPayload).repository?.full_name;
}

function githubSender(payload: unknown): string | null {
  return (payload as GithubPayload).sender?.login ?? null;
}

export function pipelineStatus(status: string | undefined): PipelineStatus | null {
  const value = status;
  if (!value) return null;
  if (value === 'success' || value === 'passed') return 'success';
  if (
    value === 'failure' ||
    value === 'failed' ||
    value === 'timed_out' ||
    value === 'action_required' ||
    value === 'startup_failure'
  )
    return 'failed';
  if (value === 'cancelled' || value === 'canceled') return 'canceled';
  if (value === 'skipped' || value === 'neutral' || value === 'stale') return 'skipped';
  if (
    value === 'created' ||
    value === 'queued' ||
    value === 'waiting' ||
    value === 'waiting_for_resource' ||
    value === 'preparing' ||
    value === 'pending' ||
    value === 'manual' ||
    value === 'scheduled'
  )
    return 'pending';
  if (value === 'running' || value === 'in_progress') return 'running';
  return null;
}

function parseGithubPullRequest(payload: unknown): PullRequestEvent | null {
  const { action, pull_request: pr, repository } = payload as GithubPayload;
  if (!pr?.number || !repository?.full_name) return null;
  const merged = action === 'closed' && pr.merged === true;
  const closed = action === 'closed' && !merged;
  const opened = action === 'opened' || action === 'reopened' || action === 'ready_for_review';
  // GitHub names a push to the pull request 'synchronize', Gitea and Forgejo 'synchronized'.
  const updated =
    action === 'edited' ||
    action === 'synchronize' ||
    action === 'synchronized' ||
    action === 'converted_to_draft';
  if (!opened && !updated && !merged && !closed) return null;
  return {
    kind: 'pull_request',
    action: merged ? 'merged' : closed ? 'closed' : opened ? 'opened' : 'updated',
    number: pr.number,
    title: pr.title ?? '',
    body: pr.body ?? '',
    url: httpUrl(pr.html_url),
    repo: repository.full_name,
    sourceBranch: pr.head?.ref ?? null,
    targetBranch: pr.base?.ref ?? '',
    headSha: pr.head?.sha ?? null,
    defaultBranch: repository.default_branch ?? null,
    draft: pr.draft === true,
  };
}

function parseGithubCheck(payload: unknown): CheckEvent | null {
  const { check_run: check, repository } = payload as GithubPayload;
  if (!check?.id || !check.name || !check.head_sha || !repository?.full_name) return null;
  const status =
    check.status === 'completed'
      ? pipelineStatus(check.conclusion ?? undefined)
      : pipelineStatus(check.status);
  if (!status) return null;
  return {
    kind: 'check',
    repo: repository.full_name,
    pullRequestNumbers: (check.pull_requests ?? [])
      .map((pullRequest) => pullRequest.number)
      .filter((number): number is number => number != null),
    headSha: check.head_sha,
    externalId: String(check.id),
    appId: String(check.app?.id ?? 'unknown'),
    name: check.name,
    status,
    url: httpUrl(check.details_url ?? check.html_url),
  };
}

// Gitea and Forgejo send a review as one event per decision.
const GITEA_REVIEW_EVENTS: Record<string, PullRequestReviewState> = {
  pull_request_approved: 'approved',
  pull_request_rejected: 'changes_requested',
  pull_request_comment: 'commented',
};

function isReviewEvent(event: string | undefined): event is string {
  return event === 'pull_request_review' || (!!event && event in GITEA_REVIEW_EVENTS);
}

function githubReviewState(state: string | undefined): PullRequestReviewState | null {
  const value = state?.toLowerCase();
  if (value === 'approved' || value === 'changes_requested' || value === 'commented') return value;
  return null;
}

// A review as GitHub sends it (one pull_request_review event with the decision in
// review.state and the text in review.body) or as Gitea and Forgejo send it (the text
// in review.content, the reviewer as the sender). A comment-only review with no text
// says nothing to act on.
function parseGithubReview(payload: unknown, event: string): PullRequestReviewEvent | null {
  const { action, pull_request: pr, repository, review, sender } = payload as GithubPayload;
  if (!pr?.number || !repository?.full_name) return null;
  const fromGithub = event === 'pull_request_review';
  if (fromGithub && action !== 'submitted') return null;
  const state = fromGithub ? githubReviewState(review?.state) : GITEA_REVIEW_EVENTS[event];
  if (!state) return null;
  const body = (fromGithub ? review?.body : review?.content) ?? '';
  const reviewer = fromGithub ? review?.user?.login : sender?.login;
  if (!reviewer) return null;
  if (state === 'commented' && body.trim() === '') return null;
  return {
    kind: 'pull_request_review',
    repo: repository.full_name,
    number: pr.number,
    url: httpUrl(review?.html_url) ?? httpUrl(pr.html_url),
    state,
    body,
    reviewer,
    author: pr.user?.login ?? null,
  };
}

function parseGithubBranch(payload: unknown, headers: DeliveryHeaders): BranchEvent | null {
  const value = payload as GithubPayload;
  const event = headers['x-github-event'] ?? headers['x-gitea-event'] ?? headers['x-forgejo-event'];
  if (!['create', 'delete'].includes(event ?? '') || value.ref_type !== 'branch') return null;
  if (!value.ref || !value.repository?.full_name) return null;
  const base = httpUrl(value.repository.html_url);
  // Gitea and Forgejo serve a branch under /src/branch/; Forgejo has no /tree/ route.
  const branchPath = gitea.matches(headers) ? 'src/branch' : 'tree';
  return {
    kind: 'branch',
    action: event === 'delete' ? 'deleted' : 'created',
    repo: value.repository.full_name,
    branch: value.ref,
    url: base ? `${base}/${branchPath}/${refPath(value.ref)}` : null,
    headSha: event === 'delete' ? null : (value.sha ?? null),
    defaultBranch: value.repository.default_branch ?? value.master_branch ?? null,
  };
}

function parseGithubPayload(payload: unknown, headers: DeliveryHeaders): GitEvent | null {
  const event = headers['x-github-event'] ?? headers['x-gitea-event'] ?? headers['x-forgejo-event'];
  if (event === 'check_run') return parseGithubCheck(payload);
  if (event === 'create' || event === 'delete') return parseGithubBranch(payload, headers);
  if (isReviewEvent(event)) return parseGithubReview(payload, event);
  if (event === 'issues') return parseGithubIssue(payload);
  if (event === 'issue_comment') return parseGithubIssueComment(payload);
  return parseGithubPullRequest(payload);
}

const github: GitProvider = {
  key: () => 'github',
  label: () => 'GitHub',
  matches: (h) => h['x-github-event'] != null,
  verify: (secret, body, h) => hmacValid(secret, body, h['x-hub-signature-256']),
  deliveryId: (h) => h['x-github-delivery'],
  repo: githubRepo,
  sender: githubSender,
  parse: single(parseGithubPayload),
};

// Gitea and Forgejo send GitHub-shaped payloads under their own headers, plus
// GitHub's for compatibility — so this is matched before the GitHub adapter. Both
// repeat the same digest under every signature header they know, and a Forgejo
// delivery carries X-Gitea-Event too, so either header can be the one that arrives.
const gitea: GitProvider = {
  key: (h) => (h['x-forgejo-event'] != null ? 'forgejo' : 'gitea'),
  label: (h) => (h['x-forgejo-event'] != null ? 'Forgejo' : 'Gitea'),
  matches: (h) => h['x-gitea-event'] != null || h['x-forgejo-event'] != null,
  verify: (secret, body, h) =>
    hmacValid(
      secret,
      body,
      h['x-forgejo-signature'] ?? h['x-gitea-signature'] ?? h['x-hub-signature-256'],
    ),
  deliveryId: (h) => h['x-forgejo-delivery'] ?? h['x-gitea-delivery'],
  repo: githubRepo,
  sender: githubSender,
  parse: single(parseGithubPayload),
};

interface GitlabPayload {
  before?: string;
  after?: string;
  ref?: string;
  checkout_sha?: string;
  object_kind?: string;
  object_attributes?: {
    iid?: number;
    title?: string;
    description?: string | null;
    url?: string;
    action?: string;
    status?: string;
    ref?: string;
    web_url?: string;
    id?: number;
    source_branch?: string;
    target_branch?: string;
    sha?: string;
    last_commit?: { id?: string };
    merge_commit_sha?: string | null;
    squash_commit_sha?: string | null;
    draft?: boolean;
    work_in_progress?: boolean;
    state?: string;
    confidential?: boolean;
    noteable_type?: string;
    note?: string;
  };
  project?: { path_with_namespace?: string; default_branch?: string; web_url?: string };
  merge_request?: { iid?: number; source_branch?: string };
  issue?: { iid?: number; confidential?: boolean };
  labels?: { title?: string }[];
  user?: { id?: number; username?: string };
  changes?: {
    draft?: { previous?: boolean; current?: boolean };
    title?: unknown;
    description?: unknown;
    labels?: unknown;
  };
}

// A confidential issue is never synced: its project's members may be fewer than the
// members of the project it would be copied to.
function parseGitlabIssue(payload: GitlabPayload): IssueEvent | null {
  const { object_attributes: issue, project, labels, user, changes } = payload;
  if (!issue?.iid || !project?.path_with_namespace || issue.confidential) return null;
  let changed: IssueField[];
  if (issue.action === 'open') changed = ALL_ISSUE_FIELDS;
  else if (issue.action === 'close' || issue.action === 'reopen') changed = ['state'];
  else if (issue.action === 'update') {
    changed = [];
    if (changes?.title) changed.push('title');
    if (changes?.description) changed.push('body');
    if (changes?.labels) changed.push('labels');
  } else return null;
  return {
    kind: 'issue',
    action: issue.action === 'open' ? 'opened' : 'updated',
    repo: project.path_with_namespace,
    changed,
    number: issue.iid,
    title: issue.title ?? '',
    body: issue.description ?? '',
    url: httpUrl(issue.url),
    state: issue.state === 'closed' ? 'closed' : 'open',
    stateReason: issue.state === 'closed' ? 'completed' : null,
    labels: labelNames((labels ?? []).map((l) => l.title)),
    author: user?.username ?? null,
  };
}

// GitLab sends a note without an action before 16.x and with 'create' or 'update'
// after. It sends nothing when a note is deleted.
function parseGitlabNote(payload: GitlabPayload): IssueCommentEvent | null {
  const { object_attributes: note, project, issue, user } = payload;
  if (note?.noteable_type !== 'Issue' || !note.note || !note.id || !issue?.iid) return null;
  if (issue.confidential) return null;
  const action = note.action == null || note.action === 'create' ? 'created' : note.action;
  if (action !== 'created' && action !== 'update') return null;
  if (!project?.path_with_namespace) return null;
  return {
    kind: 'issue_comment',
    action: action === 'update' ? 'edited' : 'created',
    repo: project.path_with_namespace,
    number: issue.iid,
    id: String(note.id),
    body: note.note,
    author: user?.username ?? null,
    authorId: user?.id ? String(user.id) : null,
  };
}

// An issue in the GitLab API answer, which differs from its webhook shape.
export function gitlabIssueSnapshot(value: unknown): IssueSnapshot | null {
  const issue = value as {
    iid?: number;
    title?: string;
    description?: string | null;
    web_url?: string;
    state?: string;
    labels?: string[];
    confidential?: boolean;
    author?: { username?: string };
  } | null;
  if (!issue?.iid || issue.confidential) return null;
  const closed = issue.state === 'closed';
  return {
    number: issue.iid,
    title: issue.title ?? '',
    body: issue.description ?? '',
    url: httpUrl(issue.web_url),
    state: closed ? 'closed' : 'open',
    stateReason: closed ? 'completed' : null,
    labels: labelNames(issue.labels ?? []),
    author: issue.author?.username ?? null,
  };
}

const gitlab: GitProvider = {
  key: () => 'gitlab',
  label: () => 'GitLab',
  matches: (h) => h['x-gitlab-event'] != null,
  // GitLab sends the secret token as-is instead of signing the body.
  verify: (secret, _body, h) => tokenValid(secret, h['x-gitlab-token']),
  // Idempotency-Key is the id GitLab keeps stable across retries. X-Gitlab-Event-UUID
  // is only a fallback for versions that predate it: events one webhook triggers in
  // turn share its value, so it cannot identify a delivery on its own.
  deliveryId: (h) => h['idempotency-key'] ?? h['x-gitlab-event-uuid'],
  repo: (payload) => (payload as GitlabPayload).project?.path_with_namespace,
  sender: (payload) => (payload as GitlabPayload).user?.username ?? null,
  parse: single((payload) => {
    const { object_kind: kind, object_attributes: mr, project, changes } = payload as GitlabPayload;
    if (!project?.path_with_namespace) return null;
    if (kind === 'push') {
      const push = payload as GitlabPayload;
      const branch = push.ref?.replace(/^refs\/heads\//, '');
      const zero = /^0+$/;
      const created = push.before != null && zero.test(push.before) && !zero.test(push.after ?? '');
      const deleted = push.after != null && zero.test(push.after);
      if (!branch || (!created && !deleted)) return null;
      return {
        kind: 'branch',
        action: deleted ? 'deleted' : 'created',
        repo: project.path_with_namespace,
        branch,
        url: project.web_url ? httpUrl(`${project.web_url}/-/tree/${refPath(branch)}`) : null,
        headSha: deleted ? null : (push.checkout_sha ?? push.after ?? null),
        defaultBranch: project.default_branch ?? null,
      };
    }
    if (kind === 'pipeline') {
      const pipeline = mr;
      const status = pipelineStatus(pipeline?.status);
      if (!status) return null;
      const pipelineUrl =
        pipeline?.url ??
        pipeline?.web_url ??
        (project.web_url && pipeline?.id
          ? `${project.web_url}/-/pipelines/${pipeline.id}`
          : undefined);
      return {
        kind: 'pipeline',
        repo: project.path_with_namespace,
        pullRequestNumber: (payload as GitlabPayload).merge_request?.iid ?? null,
        headSha: pipeline?.sha ?? null,
        status,
        url: httpUrl(pipelineUrl),
      };
    }
    if (kind === 'issue') return parseGitlabIssue(payload as GitlabPayload);
    if (kind === 'note') return parseGitlabNote(payload as GitlabPayload);
    if (kind !== 'merge_request' || !mr?.iid) return null;
    // Marking a draft merge request ready is one of the many edits GitLab reports
    // as "update"; only the changes diff says which one it was.
    const readied =
      mr.action === 'update' &&
      changes?.draft?.previous === true &&
      changes.draft.current === false;
    const opened = mr.action === 'open' || mr.action === 'reopen' || readied;
    const merged = mr.action === 'merge';
    const closed = mr.action === 'close';
    const updated = mr.action === 'update' && !readied;
    if (!opened && !merged && !closed && !updated) return null;
    return {
      kind: 'pull_request',
      action: merged ? 'merged' : closed ? 'closed' : opened ? 'opened' : 'updated',
      number: mr.iid,
      title: mr.title ?? '',
      body: mr.description ?? '',
      url: httpUrl(mr.url),
      repo: project.path_with_namespace,
      sourceBranch: mr.source_branch ?? null,
      targetBranch: mr.target_branch ?? '',
      headSha:
        (merged ? (mr.merge_commit_sha ?? mr.squash_commit_sha) : null) ??
        mr.last_commit?.id ??
        null,
      defaultBranch: project.default_branch ?? null,
      draft: mr.draft === true || mr.work_in_progress === true,
    };
  }),
};

interface BitbucketRef {
  type?: string;
  name?: string;
  target?: { hash?: string };
  links?: { html?: { href?: string } };
}

interface BitbucketPayload {
  actor?: { nickname?: string; display_name?: string };
  push?: { changes?: { new?: BitbucketRef | null; old?: BitbucketRef | null }[] };
  pullrequest?: {
    id?: number;
    title?: string;
    description?: string | null;
    draft?: boolean;
    destination?: { branch?: { name?: string } };
    source?: { branch?: { name?: string }; commit?: { hash?: string } };
    links?: { html?: { href?: string } };
  };
  repository?: { full_name?: string; mainbranch?: { name?: string } };
}

// Bitbucket has no branch events: a push reports every reference it changed, with
// `old` null for a new one and `new` null for a deleted one.
function parseBitbucketPush(value: BitbucketPayload): BranchEvent[] {
  const repo = value.repository?.full_name;
  if (!repo) return [];
  return (value.push?.changes ?? []).flatMap((change): BranchEvent[] => {
    const created = !change.old && change.new?.type === 'branch';
    const deleted = !change.new && change.old?.type === 'branch';
    const ref = created ? change.new : deleted ? change.old : null;
    if (!ref?.name) return [];
    return [
      {
        kind: 'branch',
        action: created ? 'created' : 'deleted',
        repo,
        branch: ref.name,
        url: httpUrl(ref.links?.html?.href),
        headSha: created ? (ref.target?.hash ?? null) : null,
        defaultBranch: value.repository?.mainbranch?.name ?? null,
      },
    ];
  });
}

const bitbucket: GitProvider = {
  key: () => 'bitbucket',
  label: () => 'Bitbucket',
  matches: (h) => h['x-event-key'] != null,
  // Bitbucket signs the body with the webhook secret and sends the digest as
  // "sha256=<hex>" in X-Hub-Signature.
  verify: (secret, body, h) => hmacValid(secret, body, h['x-hub-signature']),
  deliveryId: (h) => h['x-request-uuid'] ?? h['x-request-id'],
  repo: (payload) => (payload as BitbucketPayload).repository?.full_name,
  sender: (payload) => {
    const actor = (payload as BitbucketPayload).actor;
    return actor?.nickname ?? actor?.display_name ?? null;
  },
  parse: (payload, headers) => {
    const key = headers['x-event-key'];
    if (key === 'repo:push') return parseBitbucketPush(payload as BitbucketPayload);
    const opened = key === 'pullrequest:created';
    const merged = key === 'pullrequest:fulfilled';
    const closed = key === 'pullrequest:rejected';
    const updated = key === 'pullrequest:updated';
    if (!opened && !merged && !closed && !updated) return [];
    const { pullrequest: pr, repository } = payload as BitbucketPayload;
    if (!pr?.id || !repository?.full_name) return [];
    const event: PullRequestEvent = {
      kind: 'pull_request',
      action: merged ? 'merged' : closed ? 'closed' : opened ? 'opened' : 'updated',
      number: pr.id,
      title: pr.title ?? '',
      body: pr.description ?? '',
      url: httpUrl(pr.links?.html?.href),
      repo: repository.full_name,
      sourceBranch: pr.source?.branch?.name ?? null,
      targetBranch: pr.destination?.branch?.name ?? '',
      headSha: pr.source?.commit?.hash ?? null,
      // Not part of the documented repository entity, so it is usually absent and
      // the merged-into-default-branch check is off for Bitbucket.
      defaultBranch: repository.mainbranch?.name ?? null,
      draft: pr.draft === true,
    };
    return [event];
  },
};

const PROVIDERS: GitProvider[] = [gitea, gitlab, bitbucket, github];

export function detectProvider(headers: DeliveryHeaders): GitProvider | null {
  return PROVIDERS.find((p) => p.matches(headers)) ?? null;
}
