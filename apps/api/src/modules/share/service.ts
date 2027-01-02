import { randomUUID } from 'node:crypto';
import {
  db,
  documentAsset,
  issue,
  issueAttachment,
  projectColumn,
  projectDocument,
  projectView,
  team,
  workspace,
} from '@repo/db';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { HttpError, iso, shareLive } from '#shared/lib';
import { getProjectById, projectFeatures, type ProjectRow } from '#modules/projects/service';
import { listColumns } from '#modules/columns/service';
import { listIssueTypes } from '#modules/issue-types/service';
import { listLabels, listLabelGroups } from '#modules/labels/service';
import { listCustomFields } from '#modules/custom-fields/service';
import { listAssigneeCandidates } from '#modules/members/service';
import { getIssue, getIssueFieldValues, listIssues, type IssueRow } from '#modules/issues/service';
import { listFeed, type FeedItemRow } from '#modules/issues/activity';
import {
  attachBoardLinks,
  listIssueLinks,
  type BoardIssueLink,
  type IssueLinkRow,
} from '#modules/issues/links';
import { getParentRef, listSubtasks, type IssueRef } from '#modules/issues/subtasks';
import { applyFilters } from '#modules/views/filters';
import { revokedDocumentShare } from '#modules/documents/access';
import { storedDocumentJson } from '#modules/documents/markdown';
import { expandDocumentBlocks, rewriteAssetUrls } from '#modules/documents/service';
import { projectSharingEnabled, spaceSharingEnabled } from '#modules/workspaces/service';
import {
  inSpace,
  spaceOf,
  visibleDocumentSpace,
  type DocumentSpace,
} from '#modules/documents/space';
import { getLimits } from '#shared/limits';
import {
  embedsIssueAttachment,
  issueAttachmentIdsByIssue,
  rewriteIssueAttachmentUrls,
  sharedAttachmentPrefix,
} from './attachments';

// Public read-only sharing: an issue, a saved view or a document carries an unguessable
// share_token that, when set, makes it readable without a session through the
// /share/* routes. Enabling sets the token; revoking clears it. The public reads
// return a self-contained bundle (project scaffold + the entity) so the read-only
// page needs no other authenticated call.
//
// Turning sharing off for the instance, the workspace or the team closes the links it
// covers: they answer as unknown and a new one is refused, while revoking still works.
// The tokens stay, so turning it on again opens the same links.

// The project scaffold a read-only page needs to render issues: the same shape as
// GET /projects/:projectKey minus the caller's viewer/permissions. Member emails
// are stripped — a public page shows names, never emails — and so is the team the
// project belongs to, whose name is the owner's username.
export interface ShareScaffold {
  project: Omit<ProjectRow, 'teamId' | 'teamName'>;
  columns: Awaited<ReturnType<typeof listColumns>>;
  issueTypes: Awaited<ReturnType<typeof listIssueTypes>>;
  labels: Awaited<ReturnType<typeof listLabels>>;
  labelGroups: Awaited<ReturnType<typeof listLabelGroups>>;
  assignees: Array<{
    userId: string;
    name: string;
    image: string | null;
    kind: 'member' | 'agent';
    agentKind: 'external' | 'internal' | null;
  }>;
  customFields: Awaited<ReturnType<typeof listCustomFields>>;
}

export interface SharedIssueBundle {
  project: ShareScaffold;
  issue: IssueRow & {
    fields: Awaited<ReturnType<typeof getIssueFieldValues>>;
    links: IssueLinkRow[];
    parent: IssueRef | null;
    subtasks: IssueRef[];
    ancestors: IssueRef[];
  };
  feed: FeedItemRow[];
}

export interface SharedViewBundle {
  project: ShareScaffold;
  view: {
    name: string;
    icon: string | null;
    display: unknown;
    // Whether the link exposes the full issues or only the reduced payload (see
    // redactIssue).
    extended: boolean;
  };
  issues: (IssueRow & { links: BoardIssueLink[]; subtaskCount: number; checklists: never[] })[];
}

// The scaffold for a bundle. Without `extended` it carries only what the reduced
// issue payload can reference — the columns and issue types — so a link that hides
// the people, labels and custom fields does not name them in the scaffold either.
async function buildScaffold(project: ProjectRow, extended: boolean): Promise<ShareScaffold> {
  const [columns, issueTypes, labels, labelGroups, assignees, customFields] = await Promise.all([
    listColumns(project.id),
    listIssueTypes(project.id),
    extended ? listLabels(project.id) : [],
    extended ? listLabelGroups(project.id) : [],
    extended ? listAssigneeCandidates(project.id) : [],
    extended ? listCustomFields(project.id, { allTypes: true }) : [],
  ]);
  const { teamId: _teamId, teamName: _teamName, ...publicProject } = project;
  return {
    project: publicProject,
    columns,
    issueTypes,
    labels,
    labelGroups,
    // Drop the email — a public page renders names and avatars only.
    assignees: assignees.map((a) => ({
      userId: a.userId,
      name: a.name,
      image: a.image,
      kind: a.kind,
      agentKind: a.agentKind,
    })),
    customFields,
  };
}

// Only the filter needs these ids. Even extended public links omit them.
function withoutInitiativeLabels({ initiativeLabelIds: _, ...row }: IssueRow): IssueRow {
  return row;
}

// Cuts an issue down to what a non-extended share exposes: its title, description,
// state, type, priority, dates, and its place among the other issues. The people on
// it, its planning (initiative, cycle), its labels and its custom field values stay
// private.
function redactIssue<T extends IssueRow>(row: T): T {
  return {
    ...row,
    initiative: null,
    cycle: null,
    assigneeUserId: null,
    delegateUserId: null,
    createdByUserId: null,
    labelIds: [],
    fieldValues: [],
  };
}

const REWRITTEN_ACTIVITY_ACTIONS = new Set(['description', 'field']);

function rewriteSide(
  side: FeedItemRow['payload']['to'],
  rewrite: (text: string) => string,
): FeedItemRow['payload']['to'] {
  if (!side || typeof side.value !== 'string') return side;
  const next = rewrite(side.value);
  return next === side.value ? side : { ...side, value: next };
}

function rewriteFeedItem(item: FeedItemRow, rewrite: (text: string) => string): FeedItemRow {
  if (item.body) return { ...item, body: rewrite(item.body) };
  if (!item.action || !REWRITTEN_ACTIVITY_ACTIONS.has(item.action)) return item;
  const from = rewriteSide(item.payload.from, rewrite);
  const to = rewriteSide(item.payload.to, rewrite);
  if (from === item.payload.from && to === item.payload.to) return item;
  const payload = { ...item.payload };
  if (from !== item.payload.from) payload.from = from;
  if (to !== item.payload.to) payload.to = to;
  return { ...item, payload };
}

function feedItemEmbedsAttachment(item: FeedItemRow, publicId: string): boolean {
  if (item.body && embedsIssueAttachment(item.body, publicId)) return true;
  if (!item.action || !REWRITTEN_ACTIVITY_ACTIONS.has(item.action)) return false;
  return (
    (typeof item.payload.from?.value === 'string' &&
      embedsIssueAttachment(item.payload.from.value, publicId)) ||
    (typeof item.payload.to?.value === 'string' &&
      embedsIssueAttachment(item.payload.to.value, publicId))
  );
}

async function issueAttachmentShownInShare(
  issueId: number,
  description: string,
  extended: boolean,
  publicId: string,
): Promise<boolean> {
  if (embedsIssueAttachment(description, publicId)) return true;
  if (!extended) return false;
  const [fields, feed] = await Promise.all([getIssueFieldValues(issueId), issueFeed(issueId)]);
  if (fields.some((f) => typeof f.value === 'string' && embedsIssueAttachment(f.value, publicId))) {
    return true;
  }
  return feed.some((item) => feedItemEmbedsAttachment(item, publicId));
}

// The read-only feed shows the newest activity; a public share never paginates,
// so it is capped at listFeed's max page (100). An issue with more than that
// shows its latest 100 entries. Reactions are left out: they name members who wrote
// nothing in the issue. So are the links to the repository, which may be private.
async function issueFeed(issueId: number): Promise<FeedItemRow[]> {
  const page = await listFeed(issueId, { limit: 100 });
  return page.items.map((item) => ({ ...item, reactions: [], repositoryComment: null }));
}

// Builds the read-only bundle for one issue, shared by the shared-issue page and
// a card opened from a shared board. keepShareToken keeps the issue's own share
// token in the bundle; it is meaningful only on the shared-issue page and stripped
// elsewhere, so a shared board never leaks its issues' individual tokens.
// onlyIssueIds limits the relations and the subtask hierarchy to the issues a
// shared board shows, so they cannot name one its filter excludes. Without it the
// bundle is a link to one issue, which shares what is under the issue and nothing
// about its parent.
async function issueBundle(
  issueRow: IssueRow,
  {
    keepShareToken,
    extended,
    onlyIssueIds,
    shareAttachmentsPrefix,
  }: {
    keepShareToken: boolean;
    extended: boolean;
    onlyIssueIds?: Set<number>;
    shareAttachmentsPrefix: string;
  },
): Promise<SharedIssueBundle> {
  const project = await getProjectById(issueRow.projectId);
  if (!project) throw new Error('project missing for shared issue');
  const withParent = onlyIssueIds !== undefined;
  const [scaffold, fields, feed, links, parent, subtasks, attachmentsByIssue] = await Promise.all([
    buildScaffold(project, extended),
    extended ? getIssueFieldValues(issueRow.id) : [],
    extended ? issueFeed(issueRow.id) : [],
    listIssueLinks(issueRow.id),
    withParent ? getParentRef(issueRow.parentId) : null,
    listSubtasks(issueRow.id),
    issueAttachmentIdsByIssue([issueRow.id]),
  ]);
  const attachmentIds = attachmentsByIssue.get(issueRow.id) ?? new Set<string>();
  const rewrite = (text: string) =>
    rewriteIssueAttachmentUrls(text, shareAttachmentsPrefix, attachmentIds);
  const shown = (id: number) => !onlyIssueIds || onlyIssueIds.has(id);
  // The issues it names keep their assignee private too, as redactIssue does.
  const visibleRef = (ref: IssueRef): IssueRef =>
    extended ? ref : { ...ref, assigneeUserId: null };
  const shownParent = parent && shown(parent.id) ? visibleRef(parent) : null;
  const visible = extended ? issueRow : redactIssue(issueRow);
  const rewrittenFeed = (withParent ? feed : feed.filter((item) => item.action !== 'parent')).map(
    (item) => rewriteFeedItem(item, rewrite),
  );
  return {
    project: scaffold,
    issue: {
      ...visible,
      description: rewrite(visible.description),
      fieldValues: visible.fieldValues.map((f) =>
        typeof f.value === 'string' ? { ...f, value: rewrite(f.value) } : f,
      ),
      parentId: withParent ? visible.parentId : null,
      shareToken: keepShareToken ? issueRow.shareToken : null,
      shareExtended: keepShareToken && issueRow.shareExtended,
      // The repository may be private.
      source: null,
      fields: fields.map((f) =>
        typeof f.value === 'string' ? { ...f, value: rewrite(f.value) } : f,
      ),
      links: links
        .filter((link) => shown(link.issue.id))
        .map((link) => ({ ...link, issue: visibleRef(link.issue) })),
      parent: shownParent,
      subtasks: subtasks.filter((subtask) => shown(subtask.id)).map(visibleRef),
      // A public page names the direct parent only, not the issues above it.
      ancestors: shownParent ? [shownParent] : [],
    },
    feed: rewrittenFeed,
  };
}

// --- Expiry ---------------------------------------------------------------------

// A link can carry an expiry. Past it the link is dead: the public reads no longer
// match its token, the issue and the view report themselves as not shared, and the
// expiry sweep clears the token for good. Enabling it again issues a fresh token, so
// a link that has expired never comes back to life.

// How the enable call changes the expiry: a moment, null for never, or undefined to
// leave it as it stands (the same convention as `extended`).
export type ShareExpiry = Date | null | undefined;

// The SQL form of shareLive for a token lookup.
function activeShare(expiresAt: AnyColumn): SQL {
  return or(isNull(expiresAt), gt(expiresAt, new Date()))!;
}

// Clears the token of every share whose expiry has passed. Returns how many links
// it revoked. Runs from the api's background loop.
export async function sweepExpiredShares(): Promise<number> {
  const now = new Date();
  const [issues, views, documents] = await Promise.all([
    db
      .update(issue)
      .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
      .where(and(isNotNull(issue.shareToken), lte(issue.shareExpiresAt, now)))
      .returning({ id: issue.id }),
    db
      .update(projectView)
      .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
      .where(and(isNotNull(projectView.shareToken), lte(projectView.shareExpiresAt, now)))
      .returning({ id: projectView.id }),
    db
      .update(projectDocument)
      .set(revokedDocumentShare)
      .where(and(isNotNull(projectDocument.shareToken), lte(projectDocument.shareExpiresAt, now)))
      .returning({ id: projectDocument.id }),
  ]);
  return issues.length + views.length + documents.length;
}

// --- Enable / revoke ------------------------------------------------------------

export interface ShareState {
  token: string;
  expiresAt: string | null;
}

// Enables sharing for an issue. An already-shared issue keeps its token, so the
// same call also flips `extended` or moves the expiry of a live link; omitting
// either leaves it as it stands. An expired link is replaced by a fresh token and
// starts without an expiry unless one is given. Returns the token and expiry, or
// null if the issue does not exist.
export async function enableIssueShare(
  issueId: number,
  extended?: boolean,
  expiresAt?: ShareExpiry,
): Promise<ShareState | null> {
  const rows = await db
    .select({ token: issue.shareToken, expiresAt: issue.shareExpiresAt })
    .from(issue)
    .where(eq(issue.id, issueId));
  if (rows.length === 0) return null;
  const next = nextShare(rows[0], extended, expiresAt);
  await db
    .update(issue)
    .set({ shareToken: next.token, shareExpiresAt: next.expiresAt, shareExtended: next.choice })
    .where(eq(issue.id, issueId));
  return next.state;
}

// What an enable call writes, shared by issues, views and documents: the token, the
// expiry, and the link's choice (`extended`, or a document's `includeChildren`).
// An undefined choice leaves the column as it stands. `live` tells a caller with a
// second choice whether the link is new (see nextChoice).
function nextShare(
  current: { token: string | null; expiresAt: Date | null },
  choice: boolean | undefined,
  expiresAt: ShareExpiry,
): {
  token: string;
  expiresAt: Date | null;
  choice: boolean | undefined;
  live: boolean;
  state: ShareState;
} {
  const live = current.token !== null && shareLive(current.expiresAt);
  const token = live ? current.token! : randomUUID();
  let expiry: Date | null = null;
  if (expiresAt !== undefined) expiry = expiresAt;
  else if (live) expiry = current.expiresAt;
  return {
    token,
    expiresAt: expiry,
    choice: nextChoice(choice, live),
    live,
    state: { token, expiresAt: expiry ? iso(expiry) : null },
  };
}

// A fresh link starts with a choice off unless the caller turns it on.
function nextChoice(choice: boolean | undefined, live: boolean): boolean | undefined {
  return choice ?? (live ? undefined : false);
}

// Revokes sharing for an issue. Returns false if the issue does not exist.
export async function disableIssueShare(issueId: number): Promise<boolean> {
  const rows = await db
    .update(issue)
    .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
    .where(eq(issue.id, issueId))
    .returning({ id: issue.id });
  return rows.length > 0;
}

// Enables sharing for a view, the same way enableIssueShare does for an issue.
export async function enableViewShare(
  viewId: number,
  extended?: boolean,
  expiresAt?: ShareExpiry,
): Promise<ShareState | null> {
  const rows = await db
    .select({ token: projectView.shareToken, expiresAt: projectView.shareExpiresAt })
    .from(projectView)
    .where(eq(projectView.id, viewId));
  if (rows.length === 0) return null;
  const next = nextShare(rows[0], extended, expiresAt);
  await db
    .update(projectView)
    .set({ shareToken: next.token, shareExpiresAt: next.expiresAt, shareExtended: next.choice })
    .where(eq(projectView.id, viewId));
  return next.state;
}

export async function disableViewShare(viewId: number): Promise<boolean> {
  const rows = await db
    .update(projectView)
    .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
    .where(eq(projectView.id, viewId))
    .returning({ id: projectView.id });
  return rows.length > 0;
}

// --- Public reads ---------------------------------------------------------------

// The bundle for a shared issue link, or null if no issue carries the token or the link
// is closed.
export async function getSharedIssue(token: string): Promise<SharedIssueBundle | null> {
  const issueRow = await getIssue(await issueIdByToken(token));
  if (!issueRow || !(await projectSharingEnabled(issueRow.projectId))) return null;
  return issueBundle(issueRow, {
    keepShareToken: true,
    extended: issueRow.shareExtended,
    shareAttachmentsPrefix: sharedAttachmentPrefix('issue', token),
  });
}

// A private view has no public link, whatever token it carries.
const sharedViewByToken = (token: string) =>
  and(
    eq(projectView.shareToken, token),
    eq(projectView.isPrivate, false),
    activeShare(projectView.shareExpiresAt),
  );

// The bundle for a shared view link, or null if no view carries the token or the link
// is closed.
export async function getSharedView(token: string): Promise<SharedViewBundle | null> {
  const rows = await db.select().from(projectView).where(sharedViewByToken(token));
  const view = rows[0];
  if (!view || !(await projectSharingEnabled(view.projectId))) return null;
  const project = await getProjectById(view.projectId);
  if (!project) return null;
  const [scaffold, issues] = await Promise.all([
    buildScaffold(project, view.shareExtended),
    listIssues(project),
  ]);
  // Apply the view's own filters here so the bundle carries only the issues the
  // view shows, not the whole project. A public link must not expose issues the
  // filter excludes.
  const visible = applyFilters(issues, view.filters, scaffold.columns).map(withoutInitiativeLabels);
  // The board renders relations and subtask counts on its cards, the same way the
  // authenticated board does. Both are counted over the issues the view shows, so a
  // card cannot name or count one its filter excludes.
  const shown = new Set(visible.map((i) => i.id));
  const subtaskCounts = new Map<number, number>();
  for (const row of visible)
    if (row.parentId !== null)
      subtaskCounts.set(row.parentId, (subtaskCounts.get(row.parentId) ?? 0) + 1);
  const [cards, attachmentsByIssue] = await Promise.all([
    attachBoardLinks(visible, [project.id]),
    issueAttachmentIdsByIssue(visible.map((i) => i.id)),
  ]);
  const prefix = sharedAttachmentPrefix('view', token);
  return {
    project: scaffold,
    // The filters stay on the server: they can name assignees, labels and custom
    // field values a link without `extended` withholds, and the bundle already
    // carries only the issues they match.
    view: {
      name: view.name,
      icon: view.icon,
      display: view.display,
      extended: view.shareExtended,
    },
    // A shared board never leaks its issues' own individual share tokens.
    issues: cards.map((i) => {
      const base = view.shareExtended ? i : redactIssue(i);
      const ids = attachmentsByIssue.get(i.id);
      const rewrite = (text: string) =>
        ids ? rewriteIssueAttachmentUrls(text, prefix, ids) : text;
      return {
        ...base,
        description: rewrite(base.description),
        fieldValues: base.fieldValues.map((f) =>
          typeof f.value === 'string' ? { ...f, value: rewrite(f.value) } : f,
        ),
        shareToken: null,
        // The repository may be private.
        source: null,
        links: i.links.filter((link) => shown.has(link.issueId)),
        subtaskCount: subtaskCounts.get(i.id) ?? 0,
        // Checklists stay private on a public board.
        checklists: [],
      };
    }),
  };
}

// The read-only detail of one issue opened from a shared board. Enforces that the
// issue is one the shared view actually shows: it must belong to the view's project
// and pass the view's filters, so the board token cannot open issues the filter
// excludes (nor archived issues, which listIssues omits). Null if the token is
// unknown, the link is closed or the issue is not on the shared board.
export async function getSharedViewIssue(
  token: string,
  issueId: number,
): Promise<SharedIssueBundle | null> {
  const rows = await db
    .select({
      projectId: projectView.projectId,
      filters: projectView.filters,
      extended: projectView.shareExtended,
    })
    .from(projectView)
    .where(sharedViewByToken(token));
  if (rows.length === 0 || !(await projectSharingEnabled(rows[0].projectId))) return null;
  const project = await getProjectById(rows[0].projectId);
  if (!project) return null;
  const [columns, issues] = await Promise.all([listColumns(project.id), listIssues(project)]);
  const shown = applyFilters(issues, rows[0].filters, columns).map(withoutInitiativeLabels);
  const issueRow = shown.find((i) => i.id === issueId);
  if (!issueRow) return null;
  return issueBundle(issueRow, {
    keepShareToken: false,
    extended: rows[0].extended,
    onlyIssueIds: new Set(shown.map((i) => i.id)),
    shareAttachmentsPrefix: sharedAttachmentPrefix('view', token),
  });
}

// Resolves an issue share token to its issue id, or 0 (never a real id) when
// unknown or expired, so getIssue then returns null.
async function issueIdByToken(token: string): Promise<number> {
  const rows = await db
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.shareToken, token), activeShare(issue.shareExpiresAt)));
  return rows[0]?.id ?? 0;
}

// --- Documents ------------------------------------------------------------------

// A shared page, and with `includeChildren` its subpages, read without a session. A
// private or archived page is never readable through a link, and neither is anything
// below it.

export interface SharedDocumentPage {
  id: number;
  parentId: number | null;
  title: string;
  icon: string | null;
}

// `space` names where the page is: its project with its key, or its team or workspace.
export interface SharedDocumentBundle {
  space: { name: string; key: string | null };
  document: {
    id: number;
    title: string;
    icon: string | null;
    cover: string | null;
    coverPosition: number;
    content: string;
    contentJson: Record<string, unknown> | null;
    fullWidth: boolean;
    updatedAt: string;
  };
  // The pages the link opens, the shared page first with no parent.
  pages: SharedDocumentPage[];
  // The issues of the project this page names, when the link shows them. A page in no project
  // shows none.
  issues: SharedDocumentIssue[];
}

// An issue a shared page names: what its chip shows. It opens through the same link
// (getSharedDocumentIssue).
export interface SharedDocumentIssue {
  id: number;
  sequence: number;
  title: string;
  state: { name: string; color: string };
}

// The space of a document that may be shared, for the enable/revoke guard. A private
// page has no public link, so it is not found here.
export async function shareableDocumentSpace(documentId: number): Promise<DocumentSpace | null> {
  return visibleDocumentSpace(documentId, eq(projectDocument.isPrivate, false));
}

// Whether the page's space lets a page have a public link.
export async function documentSharingEnabled(space: DocumentSpace): Promise<boolean> {
  return space.projectId !== null
    ? projectSharingEnabled(space.projectId)
    : spaceSharingEnabled(space.workspaceId, space.teamId);
}

const readablePage = and(eq(projectDocument.isPrivate, false), isNull(projectDocument.archivedAt));

// Enables sharing for a document, the same way enableIssueShare does for an issue.
export async function enableDocumentShare(
  documentId: number,
  includeChildren?: boolean,
  includeIssues?: boolean,
  expiresAt?: ShareExpiry,
): Promise<ShareState | null> {
  const rows = await db
    .select({
      token: projectDocument.shareToken,
      expiresAt: projectDocument.shareExpiresAt,
      archivedAt: projectDocument.archivedAt,
    })
    .from(projectDocument)
    .where(eq(projectDocument.id, documentId));
  if (rows.length === 0) return null;
  if (rows[0].archivedAt) throw new HttpError(409, 'Restore this document before sharing it.');
  const next = nextShare(rows[0], includeChildren, expiresAt);
  // Checked again in the write: a page made private meanwhile must not get a token.
  const written = await db
    .update(projectDocument)
    .set({
      shareToken: next.token,
      shareExpiresAt: next.expiresAt,
      shareIncludeChildren: next.choice,
      shareIncludeIssues: nextChoice(includeIssues, next.live),
    })
    .where(and(eq(projectDocument.id, documentId), readablePage))
    .returning({ id: projectDocument.id });
  if (written.length === 0) return null;
  return next.state;
}

export async function disableDocumentShare(documentId: number): Promise<boolean> {
  const rows = await db
    .update(projectDocument)
    .set(revokedDocumentShare)
    .where(eq(projectDocument.id, documentId))
    .returning({ id: projectDocument.id });
  return rows.length > 0;
}

interface SharedPages {
  space: DocumentSpace;
  name: string;
  // The page's project, for the issues its link shows; null for a page in no project.
  project: ProjectRow | null;
  includeIssues: boolean;
  pages: SharedDocumentPage[];
}

// The name and project of a shared page's space, or null when its Docs are turned off.
async function sharedSpace(
  space: DocumentSpace,
): Promise<{ name: string; project: ProjectRow | null } | null> {
  if (space.projectId !== null) {
    const project = await getProjectById(space.projectId);
    if (!project || !projectFeatures(project).documents) return null;
    return { name: project.name, project };
  }
  if ((await getLimits(space.workspaceId)).blockedFeatures.includes('documents')) return null;
  const [row] =
    space.teamId !== null
      ? await db.select({ name: team.name }).from(team).where(eq(team.id, space.teamId))
      : await db
          .select({ name: workspace.name })
          .from(workspace)
          .where(eq(workspace.id, space.workspaceId));
  return row ? { name: row.name, project: null } : null;
}

// The shared page of a token and the pages its link opens, or null when no live link
// carries the token or the link is closed.
async function sharedDocumentPages(token: string): Promise<SharedPages | null> {
  const [root] = await db
    .select({
      id: projectDocument.id,
      workspaceId: projectDocument.workspaceId,
      teamId: projectDocument.teamId,
      projectId: projectDocument.projectId,
      title: projectDocument.title,
      icon: projectDocument.icon,
      includeChildren: projectDocument.shareIncludeChildren,
      includeIssues: projectDocument.shareIncludeIssues,
    })
    .from(projectDocument)
    .where(
      and(
        eq(projectDocument.shareToken, token),
        activeShare(projectDocument.shareExpiresAt),
        readablePage,
      ),
    );
  if (!root) return null;
  const space = spaceOf(root);
  if (!(await documentSharingEnabled(space))) return null;
  // Turning Docs off closes the space's links. Turning it on opens the same links again.
  const owner = await sharedSpace(space);
  if (!owner) return null;
  const pages: SharedDocumentPage[] = [
    { id: root.id, parentId: null, title: root.title, icon: root.icon },
  ];
  const shared: SharedPages = {
    space,
    ...owner,
    includeIssues: owner.project !== null && root.includeIssues,
    pages,
  };
  if (!root.includeChildren) return shared;
  const rows = await db
    .select({
      id: projectDocument.id,
      parentId: projectDocument.parentId,
      title: projectDocument.title,
      icon: projectDocument.icon,
    })
    .from(projectDocument)
    .where(and(inSpace(space), readablePage))
    .orderBy(asc(projectDocument.position), asc(projectDocument.id));
  const children = new Map<number, SharedDocumentPage[]>();
  for (const row of rows) {
    if (row.parentId === null) continue;
    const siblings = children.get(row.parentId);
    if (siblings) siblings.push(row);
    else children.set(row.parentId, [row]);
  }
  // Walk down from the shared page. A private or archived page is not among the rows,
  // so its subtree is never reached.
  for (let i = 0; i < pages.length; i++) pages.push(...(children.get(pages[i].id) ?? []));
  return shared;
}

// The bundle for a shared document link: the shared page, or one of the subpages its
// link opens. Null when the token is unknown, the link is closed or the page is not one
// the link opens.
export async function getSharedDocument(
  token: string,
  documentId?: number,
): Promise<SharedDocumentBundle | null> {
  const shared = await sharedDocumentPages(token);
  if (!shared) return null;
  const id = documentId ?? shared.pages[0].id;
  if (!shared.pages.some((page) => page.id === id)) return null;
  const [stored] = await db.select().from(projectDocument).where(eq(projectDocument.id, id));
  if (!stored) return null;
  const { project } = shared;
  const row = await expandDocumentBlocks(
    { ...stored, contentJson: await storedDocumentJson(projectDocument, stored) },
    { ...shared.space, documentId: id, userId: null },
    true,
  );
  // Asset URLs need a session. The page reads them through the token instead, from
  // the web's public /media route. The token goes only into the editor JSON, where each URL is a
  // value of its own, so a page written as Markdown is sent as JSON too.
  const assetUrl = (_match: string, _prefix: string | undefined, publicId: string) =>
    `/media/share/document/${token}/assets/${publicId}/raw`;
  return {
    space: { name: shared.name, key: project?.key ?? null },
    document: {
      id: row.id,
      title: row.title,
      icon: row.icon,
      cover: rewriteAssetUrls(row.cover, null, assetUrl, true),
      coverPosition: row.coverPosition,
      content: row.content,
      contentJson: rewriteAssetUrls(row.contentJson, null, assetUrl, true),
      fullWidth: row.fullWidth,
      updatedAt: iso(row.updatedAt),
    },
    pages: shared.pages,
    issues:
      shared.includeIssues && project
        ? await issuesBySequence(project.id, namedSequences(project.key, pageTexts(row)))
        : [],
  };
}

// The most issue identifiers one shared link resolves.
const MAX_NAMED_ISSUES = 500;

// The issue numbers that some text names by identifier (KEY-123).
function namedSequences(key: string, texts: string[]): number[] {
  if (!/^[A-Z0-9]+$/.test(key)) return [];
  const pattern = new RegExp(`(?<![A-Za-z0-9])${key}-([1-9]\\d{0,8})(?![A-Za-z0-9])`, 'g');
  const sequences = new Set<number>();
  for (const text of texts) {
    for (const match of text.matchAll(pattern)) {
      if (sequences.size >= MAX_NAMED_ISSUES) break;
      sequences.add(Number(match[1]));
    }
  }
  return [...sequences];
}

const pageTexts = (page: { content: string; contentJson: unknown }) => [
  page.content,
  JSON.stringify(page.contentJson),
];

// The issues of a project with these numbers, archived ones included.
async function issuesBySequence(
  projectId: number,
  sequences: number[],
): Promise<SharedDocumentIssue[]> {
  if (sequences.length === 0) return [];
  const rows = await db
    .select({
      id: issue.id,
      sequence: issue.sequenceNumber,
      title: issue.title,
      stateName: projectColumn.name,
      stateColor: projectColumn.color,
    })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(and(eq(issue.projectId, projectId), inArray(issue.sequenceNumber, sequences)))
    .orderBy(asc(issue.sequenceNumber));
  return rows.map((row) => ({
    id: row.id,
    sequence: row.sequence,
    title: row.title,
    state: { name: row.stateName, color: row.stateColor },
  }));
}

// The issue numbers named on any page a link opens.
async function sequencesOfShare(key: string, pageIds: number[]): Promise<number[]> {
  const pages = await db
    .select({ content: projectDocument.content, contentJson: projectDocument.contentJson })
    .from(projectDocument)
    .where(inArray(projectDocument.id, pageIds));
  return namedSequences(key, pages.flatMap(pageTexts));
}

// An issue that a page of a shared document names, read through the document's link
// when the link shows linked issues. It carries what a view shared without full details
// carries: no people, labels, custom fields or activity. Its subtasks and relations
// list only issues the link also names. Null when the link does not name the issue.
export async function getSharedDocumentIssue(
  token: string,
  issueId: number,
): Promise<SharedIssueBundle | null> {
  const shared = await sharedDocumentPages(token);
  const project = shared?.project;
  if (!shared?.includeIssues || !project) return null;
  const sequences = await sequencesOfShare(
    project.key,
    shared.pages.map((page) => page.id),
  );
  const named = await issuesBySequence(project.id, sequences);
  if (!named.some((row) => row.id === issueId)) return null;
  const issueRow = await getIssue(issueId);
  if (!issueRow) return null;
  return issueBundle(issueRow, {
    keepShareToken: false,
    extended: false,
    onlyIssueIds: new Set(named.map((row) => row.id)),
    shareAttachmentsPrefix: sharedAttachmentPrefix('document', token),
  });
}

// A shared document whose link shows an issue, for the issue's own share dialog.
export interface IssueDocumentShare {
  documentId: number;
  title: string;
  expiresAt: string | null;
}

// The live document links that show this issue: the shared page or one of the subpages
// its link opens names the issue, and the link shows linked issues.
export async function listIssueDocumentShares(issueId: number): Promise<IssueDocumentShare[]> {
  const issueRow = await getIssue(issueId);
  if (!issueRow) return [];
  const project = await getProjectById(issueRow.projectId);
  if (!project) return [];
  const roots = await db
    .select({
      id: projectDocument.id,
      title: projectDocument.title,
      token: projectDocument.shareToken,
      expiresAt: projectDocument.shareExpiresAt,
    })
    .from(projectDocument)
    .where(
      and(
        eq(projectDocument.projectId, project.id),
        isNotNull(projectDocument.shareToken),
        eq(projectDocument.shareIncludeIssues, true),
        activeShare(projectDocument.shareExpiresAt),
        readablePage,
      ),
    )
    .orderBy(asc(projectDocument.title));
  const shares: IssueDocumentShare[] = [];
  for (const root of roots) {
    const shared = await sharedDocumentPages(root.token!);
    if (!shared) continue;
    const sequences = await sequencesOfShare(
      project.key,
      shared.pages.map((page) => page.id),
    );
    if (!sequences.includes(issueRow.sequenceNumber)) continue;
    shares.push({
      documentId: root.id,
      title: root.title,
      expiresAt: root.expiresAt ? iso(root.expiresAt) : null,
    });
  }
  return shares;
}

// An asset of a page the link opens, or null. An asset of any other page is not
// found, even when another page embeds it.
export async function getSharedDocumentAsset(
  token: string,
  publicId: string,
): Promise<{ s3Key: string; contentType: string; filename: string } | null> {
  const shared = await sharedDocumentPages(token);
  if (!shared) return null;
  const rows = await db
    .select({
      s3Key: documentAsset.s3Key,
      contentType: documentAsset.contentType,
      filename: documentAsset.filename,
    })
    .from(documentAsset)
    .where(
      and(
        eq(documentAsset.publicId, publicId),
        inArray(
          documentAsset.documentId,
          shared.pages.map((page) => page.id),
        ),
      ),
    );
  return rows[0] ?? null;
}

export interface SharedFileObject {
  s3Key: string;
  contentType: string;
  filename: string;
}

// An attachment shown on a shared issue, or null. Without `extended` only files embedded
// in the description are served; with `extended`, custom fields and the returned feed count too.
export async function getSharedIssueAttachment(
  token: string,
  publicId: string,
): Promise<SharedFileObject | null> {
  const [row] = await db
    .select({
      issueId: issue.id,
      projectId: issue.projectId,
      extended: issue.shareExtended,
      description: issue.description,
      s3Key: issueAttachment.s3Key,
      contentType: issueAttachment.contentType,
      filename: issueAttachment.filename,
    })
    .from(issueAttachment)
    .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
    .where(
      and(
        eq(issueAttachment.publicId, publicId),
        eq(issueAttachment.internal, false),
        eq(issue.shareToken, token),
        activeShare(issue.shareExpiresAt),
      ),
    );
  if (!row || !(await projectSharingEnabled(row.projectId))) return null;
  if (!(await issueAttachmentShownInShare(row.issueId, row.description, row.extended, publicId))) {
    return null;
  }
  return { s3Key: row.s3Key, contentType: row.contentType, filename: row.filename };
}

// An attachment shown on an issue in a shared view, or null.
export async function getSharedViewAttachment(
  token: string,
  publicId: string,
): Promise<SharedFileObject | null> {
  const [view] = await db
    .select({
      projectId: projectView.projectId,
      filters: projectView.filters,
      extended: projectView.shareExtended,
    })
    .from(projectView)
    .where(sharedViewByToken(token));
  if (!view || !(await projectSharingEnabled(view.projectId))) return null;
  const [row] = await db
    .select({
      issueId: issue.id,
      description: issue.description,
      s3Key: issueAttachment.s3Key,
      contentType: issueAttachment.contentType,
      filename: issueAttachment.filename,
    })
    .from(issueAttachment)
    .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
    .where(
      and(
        eq(issueAttachment.publicId, publicId),
        eq(issueAttachment.internal, false),
        eq(issue.projectId, view.projectId),
      ),
    );
  if (!row) return null;
  if (!view.extended && !embedsIssueAttachment(row.description, publicId)) return null;
  const project = await getProjectById(view.projectId);
  if (!project) return null;
  const [columns, issues] = await Promise.all([listColumns(project.id), listIssues(project)]);
  const shown = applyFilters(issues, view.filters, columns);
  if (!shown.some((item) => item.id === row.issueId)) return null;
  if (
    view.extended &&
    !(await issueAttachmentShownInShare(row.issueId, row.description, true, publicId))
  ) {
    return null;
  }
  return { s3Key: row.s3Key, contentType: row.contentType, filename: row.filename };
}

// An attachment of an issue that a shared document opens (includeIssues on), or null.
export async function getSharedDocumentAttachment(
  token: string,
  publicId: string,
): Promise<SharedFileObject | null> {
  const shared = await sharedDocumentPages(token);
  const project = shared?.project;
  if (!shared?.includeIssues || !project) return null;
  const [row] = await db
    .select({
      sequenceNumber: issue.sequenceNumber,
      description: issue.description,
      s3Key: issueAttachment.s3Key,
      contentType: issueAttachment.contentType,
      filename: issueAttachment.filename,
    })
    .from(issueAttachment)
    .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
    .where(
      and(
        eq(issueAttachment.publicId, publicId),
        eq(issueAttachment.internal, false),
        eq(issue.projectId, project.id),
      ),
    );
  if (!row || !embedsIssueAttachment(row.description, publicId)) return null;
  const sequences = await sequencesOfShare(
    project.key,
    shared.pages.map((page) => page.id),
  );
  if (!sequences.includes(row.sequenceNumber)) return null;
  return { s3Key: row.s3Key, contentType: row.contentType, filename: row.filename };
}

// --- Project overview ------------------------------------------------------------

export interface ProjectShares {
  issues: {
    id: number;
    sequence: number;
    title: string;
    extended: boolean;
    token: string;
    expiresAt: string | null;
  }[];
  views: {
    id: number;
    name: string;
    extended: boolean;
    token: string;
    expiresAt: string | null;
  }[];
  documents: {
    id: number;
    title: string;
    includeChildren: boolean;
    includeIssues: boolean;
    token: string;
    expiresAt: string | null;
  }[];
}

const linkOf = (row: { token: string | null; expiresAt: Date | null }) => ({
  token: row.token!,
  expiresAt: row.expiresAt ? iso(row.expiresAt) : null,
});

// The live public links of a project, for the kinds the reader may see.
export async function listProjectShares(
  projectId: number,
  readable: { issues: boolean; views: boolean; documents: boolean },
): Promise<ProjectShares> {
  const [issues, views, documents] = await Promise.all([
    readable.issues
      ? db
          .select({
            id: issue.id,
            sequence: issue.sequenceNumber,
            title: issue.title,
            extended: issue.shareExtended,
            token: issue.shareToken,
            expiresAt: issue.shareExpiresAt,
          })
          .from(issue)
          .where(
            and(
              eq(issue.projectId, projectId),
              isNotNull(issue.shareToken),
              activeShare(issue.shareExpiresAt),
            ),
          )
          .orderBy(asc(issue.sequenceNumber))
      : [],
    readable.views
      ? db
          .select({
            id: projectView.id,
            name: projectView.name,
            extended: projectView.shareExtended,
            token: projectView.shareToken,
            expiresAt: projectView.shareExpiresAt,
          })
          .from(projectView)
          .where(
            and(
              eq(projectView.projectId, projectId),
              isNotNull(projectView.shareToken),
              activeShare(projectView.shareExpiresAt),
            ),
          )
          .orderBy(asc(projectView.name))
      : [],
    readable.documents
      ? db
          .select({
            id: projectDocument.id,
            title: projectDocument.title,
            includeChildren: projectDocument.shareIncludeChildren,
            includeIssues: projectDocument.shareIncludeIssues,
            token: projectDocument.shareToken,
            expiresAt: projectDocument.shareExpiresAt,
          })
          .from(projectDocument)
          .where(
            and(
              eq(projectDocument.projectId, projectId),
              isNotNull(projectDocument.shareToken),
              activeShare(projectDocument.shareExpiresAt),
              readablePage,
            ),
          )
          .orderBy(asc(projectDocument.title))
      : [],
  ]);
  return {
    issues: issues.map((row) => ({ ...row, ...linkOf(row) })),
    views: views.map((row) => ({ ...row, ...linkOf(row) })),
    documents: documents.map((row) => ({ ...row, ...linkOf(row) })),
  };
}

// Revokes every public link of the project of the kinds given. Returns how many it
// revoked.
export async function revokeProjectShares(
  projectId: number,
  kinds: { issues: boolean; views: boolean; documents: boolean },
): Promise<number> {
  const [issues, views, documents] = await Promise.all([
    kinds.issues
      ? db
          .update(issue)
          .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
          .where(and(eq(issue.projectId, projectId), isNotNull(issue.shareToken)))
          .returning({ id: issue.id })
      : [],
    kinds.views
      ? db
          .update(projectView)
          .set({ shareToken: null, shareExtended: false, shareExpiresAt: null })
          .where(and(eq(projectView.projectId, projectId), isNotNull(projectView.shareToken)))
          .returning({ id: projectView.id })
      : [],
    kinds.documents
      ? db
          .update(projectDocument)
          .set(revokedDocumentShare)
          .where(
            and(eq(projectDocument.projectId, projectId), isNotNull(projectDocument.shareToken)),
          )
          .returning({ id: projectDocument.id })
      : [],
  ]);
  return issues.length + views.length + documents.length;
}
