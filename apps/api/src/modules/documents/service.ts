import {
  agentRun,
  db,
  documentAsset,
  documentComment,
  favorite,
  lockWorkspaceStorage,
  notification,
  project,
  projectDocument,
  projectDocumentIssue,
  projectDocumentMember,
  projectDocumentRevision,
  team,
  workspace,
} from '@repo/db';
import {
  getTableColumns,
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  notExists,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import {
  MAX_CELL_SPAN,
  MAX_CODE_LANGUAGE,
  MAX_COLUMN_WIDTH,
  MAX_LIST_START,
  MAX_TITLE,
  ORDERED_LIST_TYPES,
  TEXT_ALIGNMENTS,
  documentBlockMarkdown,
  isAllowedImageStyle,
  isBlockId,
  isDocumentCover,
  isDocumentBlockKind,
  isDocumentBlockRef,
  isHexColor,
  isMentionHandle,
  isSafeDocumentImageSource,
  isSafeLinkHref,
} from '@repo/editor';
import { markdownToDocumentJson } from '@repo/editor/markdown';
import { HttpError, iso, likePattern, shareLive, storable } from '#shared/lib';
import { documentMentionHandles, fanOutTextMentions } from './mentions';
import {
  applyAccessToSubpages,
  documentVisibleTo,
  isSpaceMember,
  parentAccess,
  revokedDocumentShare,
  sameMembers,
  sharedMemberIds,
  spaceShareCandidateIds,
} from './access';
import {
  inSpace,
  inSpaces,
  lockDocumentTrees,
  projectSpace,
  readableSpaces,
  sameSpace,
  type DocumentSpace,
} from './space';
import { linkableIssueIds } from './links';
import {
  documentBlockKey,
  readDocumentBlocks,
  type DocumentBlockReader,
  type DocumentBlockText,
} from './blocks';
import { queryWords, typoMatch } from '#shared/search';
import { projectAccesses } from '#shared/access';
import { hasPermission } from '#shared/permissions';
import { getProjectsByIds } from '#modules/projects/service';
import { projectRef, projectRefSql, teamRef } from '#modules/teams/ref';
import {
  assertAttachmentStorageCapacity,
  assertAttachmentFileAllowed,
  assertAttachmentUploadAllowed,
  assertDocumentSpaceStorageCapacity,
  attachmentObjectKey,
  cloneAttachmentObject,
  deleteAttachmentObject,
  lockAttachmentStorage,
  storeAttachmentObject,
  workspaceAttachmentObjectKey,
} from '#modules/attachments/storage';

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockDocumentActor(executor: Executor, userId: string): Promise<void> {
  const rows = await executor.execute(
    sql`select id from "user" where id = ${userId} for key share`,
  );
  if (rows.length === 0) throw new HttpError(404, 'User not found');
}

async function lockDocumentActors(
  executor: Executor,
  userIds: Array<string | null>,
): Promise<void> {
  const ordered = [...new Set(userIds.filter((id): id is string => id !== null))].sort();
  for (const userId of ordered) await lockDocumentActor(executor, userId);
}

async function lockSpaceDocumentActors(
  executor: Executor,
  space: DocumentSpace,
  actorUserId: string,
): Promise<void> {
  const rows = await executor
    .selectDistinct({ ownerUserId: projectDocument.ownerUserId })
    .from(projectDocument)
    .where(inSpace(space));
  await lockDocumentActors(executor, [actorUserId, ...rows.map((row) => row.ownerUserId)]);
}

// The three states the UI offers: a private page with members it is shared with is
// restricted.
type DocumentVisibility = 'public' | 'private' | 'restricted';

export interface DocumentSummaryRow {
  id: number;
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
  parentId: number | null;
  title: string;
  icon: string | null;
  cover: string | null;
  coverPosition: number;
  metadata: Record<string, unknown>;
  fullWidth: boolean;
  isPrivate: boolean;
  visibility: DocumentVisibility;
  isLocked: boolean;
  isPinned: boolean;
  pinPosition: number | null;
  isFavorite: boolean;
  archivedAt: string | null;
  archivedByUserId: string | null;
  position: number;
  version: number;
  ownerUserId: string | null;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRow extends DocumentSummaryRow {
  // The members a private page is shared with, its owner left out.
  memberIds: string[];
  content: string;
  contentJson: Record<string, unknown> | null;
  // The public share link. A link past its expiry reads as not shared even before
  // the sweep clears it.
  shareToken: string | null;
  shareExpiresAt: string | null;
  shareIncludeChildren: boolean;
  shareIncludeIssues: boolean;
  // Both count pages hidden from the caller: a change of access reaches them too.
  hasSubpages: boolean;
  accessFromParent: boolean;
}

type DocumentRowColumns = Omit<DocumentRow, 'hasSubpages' | 'accessFromParent'>;

export interface DocumentRevisionSummaryRow {
  id: number;
  documentId: number;
  version: number;
  title: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface DocumentRevisionRow extends DocumentRevisionSummaryRow {
  parentId: number | null;
  content: string;
  contentJson: Record<string, unknown> | null;
  icon: string | null;
  cover: string | null;
  coverPosition: number;
  metadata: Record<string, unknown>;
  fullWidth: boolean;
  isPrivate: boolean;
  isLocked: boolean;
  archivedAt: string | null;
  position: number;
}

export interface DocumentAssetRow {
  publicId: string;
  documentId: number;
  uploadedByUserId: string | null;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

function visibilityOf(isPrivate: boolean, hasMembers: boolean): DocumentVisibility {
  if (!isPrivate) return 'public';
  return hasMembers ? 'restricted' : 'private';
}

function mapDocument(
  row: typeof projectDocument.$inferSelect,
  isFavorite = false,
  memberIds: string[] = [],
): DocumentRowColumns {
  const { archivedByAncestorId: _archivedByAncestorId, ...publicRow } = row;
  const shared = row.shareToken !== null && shareLive(row.shareExpiresAt);
  // A pin is kept while its page is private or archived, and shows again in its place once the
  // page is public and active.
  const isPinned = row.isPinned && !row.isPrivate && row.archivedAt === null;
  return {
    ...publicRow,
    visibility: visibilityOf(row.isPrivate, memberIds.length > 0),
    memberIds,
    isPinned,
    pinPosition: isPinned ? row.pinPosition : null,
    isFavorite,
    archivedAt: row.archivedAt ? iso(row.archivedAt) : null,
    shareToken: shared ? row.shareToken : null,
    shareExpiresAt: shared && row.shareExpiresAt ? iso(row.shareExpiresAt) : null,
    shareIncludeChildren: shared && row.shareIncludeChildren,
    shareIncludeIssues: shared && row.shareIncludeIssues,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function summaryOf(
  row: typeof projectDocument.$inferSelect,
  isFavorite = false,
  hasMembers = false,
): DocumentSummaryRow {
  const {
    content: _content,
    contentJson: _contentJson,
    memberIds: _memberIds,
    shareToken: _shareToken,
    shareExpiresAt: _shareExpiresAt,
    shareIncludeChildren: _shareIncludeChildren,
    shareIncludeIssues: _shareIncludeIssues,
    ...summary
  } = mapDocument(row, isFavorite);
  return { ...summary, visibility: visibilityOf(row.isPrivate, hasMembers) };
}

function mapRevision(row: typeof projectDocumentRevision.$inferSelect): DocumentRevisionRow {
  const { ownerUserId: _ownerUserId, ...publicRow } = row;
  return {
    ...publicRow,
    archivedAt: row.archivedAt ? iso(row.archivedAt) : null,
    createdAt: iso(row.createdAt),
  };
}

function mapAsset(row: typeof documentAsset.$inferSelect): DocumentAssetRow {
  return { ...row, createdAt: iso(row.createdAt) };
}

// The URL of a document asset. It is stored in the document body, so it names only the page: the
// page keeps its id wherever it moves.
export function documentAssetPath(documentId: number, publicId: string): string {
  return `/documents/${documentId}/assets/${publicId}/raw`;
}

export function replaceAssetReferences<T>(
  value: T,
  sourceDocumentId: number,
  targetDocumentId: number,
  publicIds: Map<string, string>,
): T {
  return rewriteAssetUrls(value, sourceDocumentId, (match, mediaPrefix, publicId) => {
    const targetPublicId = publicIds.get(publicId.toLowerCase());
    return targetPublicId
      ? `${mediaPrefix ?? ''}${documentAssetPath(targetDocumentId, targetPublicId)}`
      : match;
  });
}

// Rewrites every asset URL in a document body, its Markdown or its Tiptap JSON: those
// of one document, or of any document when documentId is null. A URL may still name the project
// the page was in when the file was added: /projects/<ref>/documents/...
// With `whole`, only a string that is an asset URL from start to end is rewritten: in a longer
// string the same path can sit inside a URL of another host.
export function rewriteAssetUrls<T>(
  value: T,
  documentId: number | null,
  replace: (match: string, mediaPrefix: string | undefined, publicId: string) => string,
  whole = false,
): T {
  if (typeof value === 'string') {
    const path = `(/(?:protected-)?media)?(?:/projects/[^/\\s"']+)?/documents/${documentId ?? '\\d+'}/assets/([0-9a-f-]{36})/raw`;
    return value.replace(new RegExp(whole ? `^${path}$` : path, 'gi'), replace) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteAssetUrls(item, documentId, replace, whole)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        rewriteAssetUrls(item, documentId, replace, whole),
      ]),
    ) as T;
  }
  return value;
}

function revisionSummaryOf(
  row: typeof projectDocumentRevision.$inferSelect,
): DocumentRevisionSummaryRow {
  const {
    parentId: _parentId,
    content: _content,
    contentJson: _contentJson,
    icon: _icon,
    cover: _cover,
    coverPosition: _coverPosition,
    metadata: _metadata,
    fullWidth: _fullWidth,
    isPrivate: _isPrivate,
    isLocked: _isLocked,
    archivedAt: _archivedAt,
    position: _position,
    ...summary
  } = mapRevision(row);
  return summary;
}

async function memberIdsOf(executor: Executor, documentId: number): Promise<string[]> {
  const rows = await executor
    .select({ userId: projectDocumentMember.userId })
    .from(projectDocumentMember)
    .where(eq(projectDocumentMember.documentId, documentId))
    .orderBy(asc(projectDocumentMember.userId));
  return rows.map((row) => row.userId);
}

async function replaceMembers(
  executor: Executor,
  documentId: number,
  userIds: string[],
): Promise<void> {
  await executor
    .delete(projectDocumentMember)
    .where(eq(projectDocumentMember.documentId, documentId));
  if (userIds.length > 0) {
    await executor
      .insert(projectDocumentMember)
      .values(userIds.map((userId) => ({ documentId, userId })));
  }
}

// The projects among projectIds whose pages the user reads, with Docs turned on. One the user
// cannot reach is left out, as is an archived one.
export async function documentProjects(userId: string, projectIds: number[]) {
  const accesses = await projectAccesses(userId, { projectIds: [...new Set(projectIds)] });
  const readable = [...accesses]
    .filter(([, access]) => hasPermission(access.permissions, 'documents', 'read'))
    .map(([id]) => id);
  const projects =
    readable.length === 0
      ? []
      : (await getProjectsByIds(readable)).filter((p) => p.documentsEnabled);
  return { accesses, projects };
}

// The spaces the Docs of a workspace's Home show: the workspace's own Docs and the team spaces the
// person reads, and those of the given projects of the workspace where they read Docs. `spaces`
// lists them all.
export async function homeSpaces(workspaceId: number, userId: string, projectIds: number[]) {
  const [{ accesses, projects }, others] = await Promise.all([
    documentProjects(userId, projectIds),
    readableSpaces(workspaceId, userId),
  ]);
  const inWorkspace = projects.filter((row) => row.workspaceId === workspaceId);
  return {
    accesses,
    others,
    projects: inWorkspace,
    spaces: [...others.map((access) => access.space), ...inWorkspace.map(projectSpace)],
  };
}

// A page's summary columns: everything but its text, and whether it is shared with chosen people.
const {
  content: _content,
  contentJson: _contentJson,
  ...pageColumns
} = getTableColumns(projectDocument);
const summaryColumns = {
  ...pageColumns,
  hasMembers: sql<boolean>`${exists(
    db
      .select({ one: sql`1` })
      .from(projectDocumentMember)
      .where(eq(projectDocumentMember.documentId, projectDocument.id)),
  )}`,
};

type SummarySource = Omit<typeof projectDocument.$inferSelect, 'content' | 'contentJson'> & {
  hasMembers: boolean;
};

// The user's favorites among the pages of these spaces, read beside the pages themselves.
async function favoriteIdsIn(spaces: DocumentSpace[], userId: string): Promise<Set<number>> {
  const rows = await db
    .select({ id: projectDocument.id })
    .from(favorite)
    .innerJoin(projectDocument, eq(projectDocument.id, favorite.documentId))
    .where(and(eq(favorite.userId, userId), inSpaces(spaces)));
  return new Set(rows.map((row) => row.id));
}

// The summaries of pages read together. A parent outside them reads as none, as for a page whose
// parent the user cannot see.
function summariesOf(rows: SummarySource[], favorites: ReadonlySet<number>): DocumentSummaryRow[] {
  const loaded = new Set(rows.map((row) => row.id));
  return rows.map(({ hasMembers, ...row }) => ({
    ...summaryOf({ ...row, content: '', contentJson: null }, favorites.has(row.id), hasMembers),
    parentId: row.parentId !== null && loaded.has(row.parentId) ? row.parentId : null,
  }));
}

export async function listDocuments(
  spaces: DocumentSpace[],
  userId: string,
  options: { q?: string; archived?: boolean } = {},
): Promise<DocumentSummaryRow[]> {
  if (spaces.length === 0) return [];
  const term = storable(options.q?.trim());
  const conditions = [
    inSpaces(spaces),
    documentVisibleTo(userId),
    options.archived ? isNotNull(projectDocument.archivedAt) : isNull(projectDocument.archivedAt),
  ];
  if (term) {
    conditions.push(
      or(
        ilike(projectDocument.content, likePattern(term)),
        // Every word in the title, a long one also with a typo.
        and(
          ...queryWords(term).map((word) =>
            or(
              ilike(projectDocument.title, likePattern(word)),
              typoMatch(word, projectDocument.title),
            ),
          ),
        ),
      ),
    );
  }
  const [rows, favorites] = await Promise.all([
    db
      .select(summaryColumns)
      .from(projectDocument)
      .where(and(...conditions))
      .orderBy(asc(projectDocument.position), asc(projectDocument.id)),
    favoriteIdsIn(spaces, userId),
  ]);
  return summariesOf(rows, favorites);
}

const HOME_UPDATED_LIMIT = 8;

// What the Docs of a workspace's Home show before a space's tree is opened: the pinned pages
// with the pages right under them, the pages the user opened (openedIds), the pages of each space
// updated last, and every page above them, so each one shows where it sits. A space's own home
// reads the same answer, so its pages count apart from those of the other spaces.
export async function listHomeDocuments(
  spaces: DocumentSpace[],
  userId: string,
  openedIds: number[],
): Promise<DocumentSummaryRow[]> {
  if (spaces.length === 0) return [];
  const live = and(inSpaces(spaces), documentVisibleTo(userId), isNull(projectDocument.archivedAt));
  const ranked = db
    .select({
      id: projectDocument.id,
      rank: sql<number>`row_number() over (partition by ${projectDocument.teamId}, ${projectDocument.projectId} order by ${projectDocument.updatedAt} desc, ${projectDocument.id} desc)`.as(
        'rank',
      ),
    })
    .from(projectDocument)
    .where(live)
    .as('ranked');
  const [updated, favorites, pinnedPages] = await Promise.all([
    db.select({ id: ranked.id }).from(ranked).where(lte(ranked.rank, HOME_UPDATED_LIMIT)),
    favoriteIdsIn(spaces, userId),
    db
      .select({ id: projectDocument.id })
      .from(projectDocument)
      .where(and(live, eq(projectDocument.isPinned, true))),
  ]);
  const pinnedChildren =
    pinnedPages.length === 0
      ? []
      : await db
          .select({ id: projectDocument.id })
          .from(projectDocument)
          .where(
            and(
              live,
              inArray(
                projectDocument.parentId,
                pinnedPages.map((row) => row.id),
              ),
            ),
          );
  const listed = [
    ...new Set(
      [...updated, ...pinnedPages, ...pinnedChildren].map((row) => row.id).concat(openedIds),
    ),
  ];
  if (listed.length === 0) return [];
  // The listed pages with their ancestors, up to the first one the caller cannot see. `union`
  // drops pages already reached, so the walk ends.
  const rows: SummarySource[] = await db
    .select(summaryColumns)
    .from(projectDocument)
    .where(
      sql`${projectDocument.id} in (
        with recursive listed as (
          select ${projectDocument.id}, ${projectDocument.parentId} from ${projectDocument}
          where ${inArray(projectDocument.id, listed)} and ${live}
          union
          select ${projectDocument.id}, ${projectDocument.parentId} from ${projectDocument}
          join listed on ${projectDocument.id} = listed.parent_id
          where ${live}
        )
        select id from listed
      )`,
    );
  return summariesOf(rows, favorites);
}

// A Docs page among a user's favorites, with the space its link opens in: a project's
// (projectRef), a team's (teamRef) or the workspace's (neither).
export interface FavoriteDocument {
  id: number;
  title: string;
  icon: string | null;
  projectRef: string | null;
  teamRef: string | null;
}

// The live pages among ids in these spaces that the user sees.
export async function favoriteDocuments(
  spaces: DocumentSpace[],
  userId: string,
  ids: number[],
): Promise<FavoriteDocument[]> {
  if (spaces.length === 0 || ids.length === 0) return [];
  const rows = await db
    .select({
      id: projectDocument.id,
      title: projectDocument.title,
      icon: projectDocument.icon,
      teamId: team.id,
      teamSlug: team.slug,
      projectKey: project.key,
    })
    .from(projectDocument)
    .leftJoin(team, eq(team.id, projectDocument.teamId))
    .leftJoin(project, eq(project.id, projectDocument.projectId))
    .where(
      and(
        inArray(projectDocument.id, ids),
        inSpaces(spaces),
        documentVisibleTo(userId),
        isNull(projectDocument.archivedAt),
      ),
    );
  return rows.map(({ teamId, teamSlug, projectKey, ...row }) => {
    const owner = teamId === null ? null : { id: teamId, slug: teamSlug };
    return {
      ...row,
      projectRef: owner && projectKey !== null ? projectRef(owner, projectKey) : null,
      teamRef: owner && projectKey === null ? teamRef(owner) : null,
    };
  });
}

// The spaces among these that hold a page the caller sees and that is not archived.
export async function spacesWithPages(
  spaces: DocumentSpace[],
  userId: string,
): Promise<DocumentSpace[]> {
  if (spaces.length === 0) return [];
  return db
    .selectDistinct({
      workspaceId: projectDocument.workspaceId,
      teamId: projectDocument.teamId,
      projectId: projectDocument.projectId,
    })
    .from(projectDocument)
    .where(and(inSpaces(spaces), documentVisibleTo(userId), isNull(projectDocument.archivedAt)));
}

export async function selectDocument(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  userId: string,
) {
  const [row] = await executor
    .select()
    .from(projectDocument)
    .where(and(eq(projectDocument.id, documentId), inSpace(space), documentVisibleTo(userId)));
  return row ?? null;
}

export async function getDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<DocumentRow | null> {
  const [found] = await db
    .select({ ...getTableColumns(projectDocument), ...readerColumns(userId) })
    .from(projectDocument)
    .where(and(eq(projectDocument.id, documentId), inSpace(space), documentVisibleTo(userId)));
  if (!found) return null;
  const { isFavorite, visibleParentId, memberIds, hasSubpages, accessFromParent, ...row } = found;
  return expandDocumentBlocks(
    mapForReader(row, { isFavorite, visibleParentId, memberIds, hasSubpages, accessFromParent }),
    { ...space, documentId, userId },
  );
}

// Each block element in the Markdown: its opening tag up to the first `</div>` after it. The
// closing tag is found once per element: a lazy `[\s\S]*?<\/div>` would scan from every unclosed
// opening tag to the end of the page, which is quadratic in a page of them.
function blockElements(content: string) {
  const open =
    /<div data-document-block="([a-z][a-z0-9-]{0,31})" data-ref="([A-Za-z0-9_-]{1,64})">/g;
  const elements: { start: number; end: number; kind: string; ref: string }[] = [];
  for (let match; (match = open.exec(content));) {
    const close = content.indexOf('</div>', open.lastIndex);
    if (close === -1) break;
    open.lastIndex = close + '</div>'.length;
    elements.push({ start: match.index, end: open.lastIndex, kind: match[1]!, ref: match[2]! });
  }
  return elements;
}

// The page with the text of its extensions' blocks, for a reader outside the editor. The Markdown
// keeps each block's element around its text, so the page written back keeps the block. With
// `json`, the editor JSON gets each block's content in its place, for the reader of a shared link,
// who has nothing to draw a block with; a block without valid content is left out there.
export async function expandDocumentBlocks<
  T extends { content: string; contentJson: Record<string, unknown> | null },
>(page: T, reader: DocumentBlockReader, json = false): Promise<T> {
  const elements = blockElements(page.content);
  const blocks = new Map<string, { kind: string; ref: string }>();
  for (const { kind, ref } of elements) blocks.set(documentBlockKey(kind, ref), { kind, ref });
  if (json && page.contentJson) {
    const visit = (node: unknown) => {
      if (!isRecord(node)) return;
      const attrs = isRecord(node.attrs) ? node.attrs : {};
      if (
        node.type === 'documentBlock' &&
        isDocumentBlockKind(attrs.kind) &&
        isDocumentBlockRef(attrs.ref)
      )
        blocks.set(documentBlockKey(attrs.kind, attrs.ref), { kind: attrs.kind, ref: attrs.ref });
      if (Array.isArray(node.content)) node.content.forEach(visit);
    };
    visit(page.contentJson);
  }
  if (blocks.size === 0) return page;
  const texts = await readDocumentBlocks([...blocks.values()], reader);
  let content = '';
  let copied = 0;
  for (const { start, end, kind, ref } of elements) {
    const text = texts.get(documentBlockKey(kind, ref))?.markdown;
    content += page.content.slice(copied, start) + documentBlockMarkdown(kind, ref, text);
    copied = end;
  }
  content += page.content.slice(copied);
  if (!json || !page.contentJson) return { ...page, content };
  return { ...page, content, contentJson: withBlockContent(page.contentJson, texts) };
}

function withBlockContent(
  node: Record<string, unknown>,
  texts: Map<string, DocumentBlockText>,
): Record<string, unknown> {
  if (!Array.isArray(node.content)) return node;
  return {
    ...node,
    content: node.content.flatMap((child: unknown) => {
      if (!isRecord(child)) return [];
      if (child.type !== 'documentBlock') return [withBlockContent(child, texts)];
      const attrs = isRecord(child.attrs) ? child.attrs : {};
      const nodes = texts.get(documentBlockKey(String(attrs.kind), String(attrs.ref)))?.json;
      if (!nodes?.length) return [];
      try {
        assertValidDocumentContentJson({ type: 'doc', content: nodes });
        return nodes;
      } catch {
        return [];
      }
    }),
  };
}

export async function listDocumentAssets(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<DocumentAssetRow[] | null> {
  if (!(await selectDocument(db, space, documentId, userId))) return null;
  const rows = await db
    .select()
    .from(documentAsset)
    .where(eq(documentAsset.documentId, documentId))
    .orderBy(asc(documentAsset.createdAt), asc(documentAsset.id));
  return rows.map(mapAsset);
}

export async function assertDocumentAssetUploadTarget(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<boolean> {
  const current = await selectDocument(db, space, documentId, userId);
  if (!current) return false;
  assertActive(current);
  assertUnlocked(current);
  return true;
}

// A new file of a page passes the instance's file rules and its space's quota: a project's own, or
// the one the files of a team space or of the workspace space share.
export async function assertDocumentUploadAllowed(
  space: DocumentSpace,
  size: number,
  contentType: string,
): Promise<void> {
  if (space.projectId !== null) {
    await assertAttachmentUploadAllowed(space.projectId, size, contentType);
    return;
  }
  await assertAttachmentFileAllowed(size, contentType);
  await assertDocumentSpaceStorageCapacity(space.workspaceId, space.teamId, size);
}

// The lock of the quota the space's files count against, taken before any other lock of a write
// that adds files.
async function lockDocumentQuota(executor: Executor, space: DocumentSpace): Promise<void> {
  if (space.projectId !== null) await lockAttachmentStorage(executor, space.projectId);
  else await lockWorkspaceStorage(executor, space.workspaceId);
}

async function assertDocumentCapacity(
  executor: Executor,
  space: DocumentSpace,
  size: number,
): Promise<void> {
  if (space.projectId !== null) {
    await assertAttachmentStorageCapacity(space.projectId, size, 0, executor);
  } else {
    await assertDocumentSpaceStorageCapacity(space.workspaceId, space.teamId, size, executor);
  }
}

export function documentObjectKey(
  space: DocumentSpace,
  documentId: number,
  filename: string,
): string {
  return space.projectId !== null
    ? attachmentObjectKey(space.projectId, 'documents', documentId, filename)
    : workspaceAttachmentObjectKey(space.workspaceId, 'documents', documentId, filename);
}

export async function storeDocumentAsset(input: {
  publicId?: string;
  space: DocumentSpace;
  documentId: number;
  userId: string;
  filename: string;
  contentType: string;
  bytes: Buffer;
}): Promise<DocumentAssetRow> {
  const { publicId, space, documentId, userId, filename, contentType, bytes } = input;
  await assertDocumentUploadAllowed(space, bytes.length, contentType);
  const key = documentObjectKey(space, documentId, filename);
  await storeAttachmentObject(key, bytes, contentType);
  try {
    const asset = await createDocumentAsset({
      publicId,
      space,
      documentId,
      userId,
      s3Key: key,
      filename,
      contentType,
      sizeBytes: bytes.length,
    });
    if (!asset) throw new HttpError(404, 'Document not found');
    return asset;
  } catch (error) {
    await deleteAttachmentObject(key);
    throw error;
  }
}

async function createDocumentAsset(input: {
  publicId?: string;
  space: DocumentSpace;
  documentId: number;
  userId: string;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}): Promise<DocumentAssetRow | null> {
  return db.transaction(async (tx) => {
    // Global lock order for asset writes is quota -> actor -> document. Holding
    // KEY SHARE prevents account deletion from taking the user row and then
    // waiting on this document while the asset FK waits back on the user.
    await lockDocumentQuota(tx, input.space);
    await lockDocumentActor(tx, input.userId);
    await assertDocumentCapacity(tx, input.space, input.sizeBytes);
    await tx.execute(
      sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${input.documentId} and ${inSpace(input.space)} for update`,
    );
    const current = await selectDocument(tx, input.space, input.documentId, input.userId);
    if (!current) return null;
    assertActive(current);
    assertUnlocked(current);
    const [row] = await tx
      .insert(documentAsset)
      .values({
        ...(input.publicId ? { publicId: input.publicId } : {}),
        documentId: input.documentId,
        uploadedByUserId: input.userId,
        s3Key: input.s3Key,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
      .returning();
    return mapAsset(row);
  });
}

export async function hasDocumentAssetPublicId(publicId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: documentAsset.id })
    .from(documentAsset)
    .where(eq(documentAsset.publicId, publicId))
    .limit(1);
  return Boolean(row);
}

export async function getDocumentAsset(
  space: DocumentSpace,
  documentId: number,
  publicId: string,
  userId: string,
): Promise<DocumentAssetRow | null> {
  if (!(await selectDocument(db, space, documentId, userId))) return null;
  const [row] = await db
    .select()
    .from(documentAsset)
    .where(and(eq(documentAsset.documentId, documentId), eq(documentAsset.publicId, publicId)));
  return row ? mapAsset(row) : null;
}

export async function deleteDocumentAsset(
  space: DocumentSpace,
  documentId: number,
  publicId: string,
  userId: string,
  manage: boolean,
): Promise<DocumentAssetRow | null> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${documentId} and ${inSpace(space)} for update`,
    );
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertActive(current);
    assertUnlocked(current);
    const [row] = await tx
      .delete(documentAsset)
      .where(and(eq(documentAsset.documentId, documentId), eq(documentAsset.publicId, publicId)))
      .returning();
    return row ? mapAsset(row) : null;
  });
}

const parentPage = alias(projectDocument, 'parent');
const childPage = alias(projectDocument, 'child');

// Selects the parent of a page only while the user may see it. A parent always shares its page's
// space.
function visibleParent(userId: string, parentId: AnyPgColumn) {
  return db
    .select({ id: parentPage.id })
    .from(parentPage)
    .where(and(eq(parentPage.id, parentId), documentVisibleTo(userId, parentPage)));
}

// What a page shows the caller beyond its row, read in the query of the page itself. A parent the
// caller cannot see reads as none.
function readerColumns(userId: string) {
  const member = projectDocumentMember;
  return {
    isFavorite: sql<boolean>`${exists(
      db
        .select({ one: sql`1` })
        .from(favorite)
        .where(and(eq(favorite.documentId, projectDocument.id), eq(favorite.userId, userId))),
    )}`,
    visibleParentId: sql<number | null>`${visibleParent(userId, projectDocument.parentId)}`,
    memberIds: sql<string[]>`coalesce(${db
      .select({ ids: sql`array_agg(${member.userId} order by ${member.userId})` })
      .from(member)
      .where(eq(member.documentId, projectDocument.id))}, '{}')`,
    hasSubpages: sql<boolean>`${exists(
      db
        .select({ one: sql`1` })
        .from(childPage)
        .where(eq(childPage.parentId, projectDocument.id)),
    )}`,
    accessFromParent: sql<boolean>`${exists(
      db
        .select({ one: sql`1` })
        .from(parentPage)
        .where(and(eq(parentPage.id, projectDocument.parentId), eq(parentPage.isPrivate, true))),
    )}`,
  };
}

type ReaderFields = {
  isFavorite: boolean;
  visibleParentId: number | null;
  memberIds: string[];
  hasSubpages: boolean;
  accessFromParent: boolean;
};

function mapForReader(
  row: typeof projectDocument.$inferSelect,
  { isFavorite, visibleParentId, memberIds, hasSubpages, accessFromParent }: ReaderFields,
): DocumentRow {
  return {
    ...mapDocument(
      { ...row, parentId: visibleParentId },
      isFavorite,
      row.isPrivate ? memberIds : [],
    ),
    hasSubpages,
    accessFromParent,
  };
}

async function mapDocumentForUser(
  executor: Executor,
  row: typeof projectDocument.$inferSelect,
  userId: string,
): Promise<DocumentRow> {
  const [reader] = await executor
    .select(readerColumns(userId))
    .from(projectDocument)
    .where(eq(projectDocument.id, row.id));
  return mapForReader(row, reader!);
}

async function assertValidParent(
  executor: Executor,
  space: DocumentSpace,
  documentId: number | null,
  parentId: number | null,
  userId: string,
): Promise<void> {
  let cursor = parentId;
  const seen = new Set<number>();
  while (cursor !== null) {
    if (cursor === documentId || seen.has(cursor)) {
      throw new HttpError(400, 'A document cannot be nested inside itself');
    }
    seen.add(cursor);
    const [parent] = await executor
      .select({
        parentId: projectDocument.parentId,
        archivedAt: projectDocument.archivedAt,
      })
      .from(projectDocument)
      .where(and(eq(projectDocument.id, cursor), inSpace(space), documentVisibleTo(userId)));
    if (!parent) {
      throw new HttpError(400, 'Parent document must belong to the same space');
    }
    if (parent.archivedAt !== null) {
      throw new HttpError(400, 'An archived document cannot be used as a parent');
    }
    cursor = parent.parentId;
  }
}

async function nextPosition(
  executor: Executor,
  space: DocumentSpace,
  parentId: number | null,
): Promise<number> {
  const sameParent =
    parentId === null ? isNull(projectDocument.parentId) : eq(projectDocument.parentId, parentId);
  const [row] = await executor
    .select({ value: sql<number>`coalesce(max(${projectDocument.position}), 0) + 1024` })
    .from(projectDocument)
    .where(and(inSpace(space), isNull(projectDocument.archivedAt), sameParent));
  return Number(row?.value ?? 1024);
}

interface DocumentMovePlan {
  position: number;
  siblingPositions: Array<{ id: number; position: number }>;
}

function safeDocumentPosition(
  previous: { position: number } | undefined,
  next: { position: number } | undefined,
  occupied: Array<{ position: number }>,
): number | null {
  let candidate: number;
  if (!previous && !next) candidate = 1024;
  else if (!previous) candidate = next!.position - 1024;
  else if (!next) candidate = previous.position + 1024;
  else {
    const gap = next.position - previous.position;
    const scale = Math.max(1, Math.abs(previous.position), Math.abs(next.position));
    if (!Number.isFinite(gap) || gap <= Number.EPSILON * scale * 4) return null;
    candidate = previous.position + gap / 2;
    if (!(candidate > previous.position && candidate < next.position)) return null;
  }
  if (!Number.isFinite(candidate)) return null;
  return occupied.some((sibling) => sibling.position === candidate) ? null : candidate;
}

type SiblingRow = { id: number; position: number };

function listOrder(left: SiblingRow, right: SiblingRow): number {
  return left.position - right.position || left.id - right.id;
}

async function planDocumentMove(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  userId: string,
  parentId: number | null,
  previousSiblingId: number | null,
  nextSiblingId: number | null,
): Promise<DocumentMovePlan> {
  if (previousSiblingId === documentId || nextSiblingId === documentId) {
    throw new HttpError(400, 'A document cannot be its own move anchor.');
  }
  const sameParent =
    parentId === null ? isNull(projectDocument.parentId) : eq(projectDocument.parentId, parentId);
  const siblings = (
    await executor
      .select({ id: projectDocument.id, position: projectDocument.position })
      .from(projectDocument)
      .where(and(inSpace(space), sameParent, isNull(projectDocument.archivedAt)))
      .orderBy(asc(projectDocument.position), asc(projectDocument.id))
  ).filter((sibling) => sibling.id !== documentId);

  // Besides a sibling, an anchor of a move to the top level may be a page listed to the caller
  // there: Private pages and the space's pages are two trees, and a page whose parent the
  // caller cannot see in its tree shows at that tree's top level, in position order.
  const anchorRow = async (anchorId: number) => {
    const sibling = siblings.find((candidate) => candidate.id === anchorId);
    if (sibling || parentId !== null) return sibling ?? null;
    const [listed] = await executor
      .select({ id: projectDocument.id, position: projectDocument.position })
      .from(projectDocument)
      .where(
        and(
          eq(projectDocument.id, anchorId),
          inSpace(space),
          isNull(projectDocument.archivedAt),
          documentVisibleTo(userId),
          notExists(
            executor
              .select({ id: parentPage.id })
              .from(parentPage)
              .where(
                and(
                  eq(parentPage.id, projectDocument.parentId),
                  eq(parentPage.isPrivate, projectDocument.isPrivate),
                  documentVisibleTo(userId, parentPage),
                ),
              ),
          ),
        ),
      );
    return listed ?? null;
  };
  const previous = previousSiblingId === null ? null : await anchorRow(previousSiblingId);
  const next = nextSiblingId === null ? null : await anchorRow(nextSiblingId);
  if (
    (previousSiblingId !== null && !previous) ||
    (nextSiblingId !== null && !next) ||
    (previous && next && listOrder(previous, next) >= 0)
  ) {
    throw new HttpError(409, 'Document order changed elsewhere. Reload it before moving.');
  }

  // Private siblings invisible to this caller may sit between two visible
  // anchors. Preserve their relative order and place the moved page immediately
  // after the previous anchor (or immediately before the next one at the start).
  const indexOf = (found: (sibling: SiblingRow) => boolean) => {
    const index = siblings.findIndex(found);
    return index < 0 ? siblings.length : index;
  };
  let insertionIndex = 0;
  if (previous) insertionIndex = indexOf((sibling) => listOrder(sibling, previous) > 0);
  else if (next) insertionIndex = indexOf((sibling) => listOrder(sibling, next) >= 0);
  const following = siblings[insertionIndex];
  const candidate = safeDocumentPosition(
    previous ?? siblings[insertionIndex - 1],
    next && (!following || listOrder(next, following) < 0) ? next : following,
    siblings,
  );
  if (candidate !== null) return { position: candidate, siblingPositions: [] };

  const orderedIds = siblings.map((sibling) => sibling.id);
  orderedIds.splice(insertionIndex, 0, documentId);
  return {
    position: (insertionIndex + 1) * 1024,
    siblingPositions: orderedIds.map((id, index) => ({ id, position: (index + 1) * 1024 })),
  };
}

// Position normalization is implementation detail, not user-visible page history. The
// setting stays on for the rest of the transaction, so this runs last. The Docs sync trigger
// of the moved page still fires, so every client refetches the normalized sibling order, while
// sibling versions remain stable.
async function applySiblingPositions(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  plan: DocumentMovePlan,
): Promise<void> {
  const normalized = plan.siblingPositions.filter((sibling) => sibling.id !== documentId);
  if (normalized.length === 0) return;
  await executor.execute(sql`select set_config('app.document_rebalance', 'true', true)`);
  const cases = sql.join(
    normalized.map((sibling) => sql`when ${sibling.id} then ${sibling.position}::double precision`),
    sql` `,
  );
  await executor
    .update(projectDocument)
    .set({
      position: sql`case ${projectDocument.id} ${cases} else ${projectDocument.position} end`,
    })
    .where(
      and(
        inSpace(space),
        inArray(
          projectDocument.id,
          normalized.map((sibling) => sibling.id),
        ),
      ),
    );
}

export async function createDocument(input: {
  space: DocumentSpace;
  userId: string;
  title?: string;
  content?: string;
  contentJson?: Record<string, unknown> | null;
  icon?: string | null;
  cover?: string | null;
  coverPosition?: number;
  metadata?: Record<string, unknown>;
  fullWidth?: boolean;
  isPrivate?: boolean;
  parentId?: number | null;
}): Promise<DocumentRow> {
  assertValidDocumentContentJson(input.contentJson);
  assertValidMetadata(input.metadata);
  const content = input.content ?? '';
  const contentJson = withStoredJson(content, input.contentJson);
  const cover = coverOf(input.cover);
  const parentId = input.parentId ?? null;
  const document = await db.transaction(async (tx) => {
    await lockDocumentActor(tx, input.userId);
    await lockDocumentTrees(tx, [input.space]);
    await assertValidParent(tx, input.space, null, parentId, input.userId);
    const inherited = await parentAccess(tx, parentId, input.userId);
    const [row] = await tx
      .insert(projectDocument)
      .values({
        ...input.space,
        parentId,
        title: input.title ?? '',
        content,
        contentJson,
        icon: input.icon,
        cover,
        coverPosition: input.coverPosition,
        metadata: input.metadata ?? {},
        fullWidth: input.fullWidth ?? false,
        isPrivate: inherited !== null || (input.isPrivate ?? false),
        position: await nextPosition(tx, input.space, parentId),
        ownerUserId: input.userId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
      })
      .returning();
    if (inherited) await replaceMembers(tx, row.id, inherited);
    return mapDocumentForUser(tx, row, input.userId);
  });
  await fanOutTextMentions({
    space: input.space,
    documentId: document.id,
    before: [],
    after: documentMentionHandles(document),
    actorUserId: input.userId,
  });
  return document;
}

function assertExpectedVersion(row: { version: number }, expected: number): void {
  if (row.version !== expected) {
    throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
  }
}

function assertActive(row: { archivedAt: Date | null }): void {
  if (row.archivedAt !== null) {
    throw new HttpError(409, 'Restore this document before changing it.');
  }
}

function assertUnlocked(row: { isLocked: boolean }): void {
  if (row.isLocked) {
    throw new HttpError(409, 'Unlock this document before changing it.');
  }
}

export function assertDeletable(
  row: { version: number; isLocked: boolean; archivedAt: Date | null },
  expected: number,
): void {
  assertExpectedVersion(row, expected);
  assertUnlocked(row);
  if (row.archivedAt === null) {
    throw new HttpError(409, 'Archive this document before deleting it.');
  }
}

export const MAX_DOCUMENT_JSON_BYTES = 1_000_000;
const MAX_DOCUMENT_JSON_NODES = 10_000;
// A mark is an element in the HTML and not a node in the JSON. Twice the nodes a save keeps hold a
// page near that limit whose texts carry one mark each.
const MAX_SAVED_HTML_NODES = 2 * MAX_DOCUMENT_JSON_NODES;
const MAX_DOCUMENT_JSON_DEPTH = 100;
const MAX_DOCUMENT_METADATA_BYTES = 16_384;
const TOO_LARGE = 'This page is too large or nested too deep. Split it into several pages.';
const DOCUMENT_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'text',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'heading',
  'horizontalRule',
  'hardBreak',
  'mention',
  'codeBlock',
  'image',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
  'taskList',
  'taskItem',
  'documentBlock',
]);
const DOCUMENT_MARK_TYPES = new Set([
  'bold',
  'italic',
  'strike',
  'code',
  'link',
  'textStyle',
  'underline',
  'highlight',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertJsonByteSize(
  value: unknown,
  maximum: number,
  field: string,
  message = `${field} exceeds the ${maximum} byte limit.`,
): void {
  let bytes: number;
  try {
    bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
  } catch {
    throw new HttpError(400, `${field} must contain valid JSON values.`);
  }
  if (bytes > maximum) throw new HttpError(400, message);
}

function documentAttributes(value: Record<string, unknown>): Record<string, unknown> {
  if (value.attrs == null) return {};
  if (!isRecord(value.attrs)) throw new HttpError(400, 'Document attrs must be an object.');
  return value.attrs;
}

function assertAllowedAttributes(
  attrs: Record<string, unknown>,
  allowed: readonly string[],
  context: string,
): void {
  const allowedKeys = new Set([...allowed, 'blockId']);
  if (attrs.blockId != null && !isBlockId(attrs.blockId))
    throw new HttpError(400, 'Invalid document block identifier.');
  const unknown = Object.keys(attrs).find((key) => !allowedKeys.has(key));
  if (unknown) throw new HttpError(400, `${context} contains an unsupported "${unknown}" attr.`);
}

function assertOptionalBoolean(value: unknown, context: string): void {
  if (value != null && typeof value !== 'boolean') {
    throw new HttpError(400, `${context} must be a boolean.`);
  }
}

function assertOptionalOneOf(value: unknown, allowed: readonly string[], context: string): void {
  if (value == null || allowed.includes(String(value))) return;
  const list =
    allowed.length < 3
      ? allowed.join(' or ')
      : `${allowed.slice(0, -1).join(', ')}, or ${allowed[allowed.length - 1]}`;
  throw new HttpError(400, `${context} must be ${list}.`);
}

function assertOptionalBoundedString(value: unknown, maximum: number, context: string): void {
  if (value == null) return;
  if (typeof value !== 'string' || value.length > maximum) {
    throw new HttpError(400, `${context} must be a string no longer than ${maximum} characters.`);
  }
}

// The cover as it is stored: a page's file by the /protected-media path the web shows it from,
// whichever of its paths was sent.
function coverOf<T extends string | null | undefined>(value: T): T {
  if (value == null) return value;
  if (!isDocumentCover(value)) {
    throw new HttpError(
      400,
      'A cover must be an http or https image URL, a Docs asset path or a gallery gradient from gradient-1 to gradient-8.',
    );
  }
  if (value.startsWith('/projects/') || value.startsWith('/documents/')) {
    return `/protected-media${value}` as T;
  }
  return value;
}

function assertSafeLinkHref(value: unknown): void {
  if (!isSafeLinkHref(value))
    throw new HttpError(
      400,
      'A link href must be an http, https, mailto or tel URL, a /path or a #anchor, up to 2048 characters with no spaces.',
    );
}

function assertSafeColor(value: unknown): void {
  if (value != null && !isHexColor(value))
    throw new HttpError(400, 'Document colors must use a hexadecimal color value.');
}

function assertDocumentNodeAttributes(node: Record<string, unknown>): void {
  const attrs = documentAttributes(node);
  switch (node.type) {
    case 'paragraph':
      assertAllowedAttributes(attrs, ['textAlign'], 'A paragraph');
      assertOptionalOneOf(attrs.textAlign, TEXT_ALIGNMENTS, 'Paragraph textAlign');
      return;
    case 'heading':
      assertAllowedAttributes(attrs, ['level', 'textAlign'], 'A heading');
      if (!Number.isInteger(attrs.level) || Number(attrs.level) < 1 || Number(attrs.level) > 6) {
        throw new HttpError(400, 'Heading level must be an integer from 1 to 6.');
      }
      assertOptionalOneOf(attrs.textAlign, TEXT_ALIGNMENTS, 'Heading textAlign');
      return;
    case 'image': {
      assertAllowedAttributes(attrs, ['src', 'alt', 'title', 'width', 'style', 'href'], 'An image');
      if (!isSafeDocumentImageSource(attrs.src))
        throw new HttpError(
          400,
          'An image src must be an http or https URL, a Docs asset path or a workspace file path, up to 4096 characters with no spaces.',
        );
      assertOptionalBoundedString(attrs.alt, MAX_TITLE, 'Image alt');
      assertOptionalBoundedString(attrs.title, MAX_TITLE, 'Image title');
      if (
        attrs.width != null &&
        (!Number.isInteger(attrs.width) || Number(attrs.width) < 1 || Number(attrs.width) > 4_096)
      ) {
        throw new HttpError(400, 'Image width must be an integer from 1 to 4096.');
      }
      if (attrs.style != null && !isAllowedImageStyle(attrs.style)) {
        throw new HttpError(400, 'Image style may only set width and max-width.');
      }
      if (attrs.href != null) assertSafeLinkHref(attrs.href);
      return;
    }
    case 'taskItem':
      assertAllowedAttributes(attrs, ['checked'], 'A task item');
      if (attrs.checked !== undefined && typeof attrs.checked !== 'boolean') {
        throw new HttpError(400, 'Task item checked must be a boolean.');
      }
      return;
    case 'tableCell':
    case 'tableHeader': {
      assertAllowedAttributes(attrs, ['colspan', 'rowspan', 'colwidth', 'align'], 'A table cell');
      assertOptionalOneOf(attrs.align, TEXT_ALIGNMENTS, 'Table cell align');
      for (const key of ['colspan', 'rowspan'] as const) {
        const span = attrs[key];
        if (
          span !== undefined &&
          (!Number.isInteger(span) || Number(span) < 1 || Number(span) > MAX_CELL_SPAN)
        ) {
          throw new HttpError(400, `Table ${key} must be an integer from 1 to 100.`);
        }
      }
      if (
        attrs.colwidth != null &&
        (!Array.isArray(attrs.colwidth) ||
          attrs.colwidth.length === 0 ||
          attrs.colwidth.length > MAX_CELL_SPAN ||
          attrs.colwidth.some(
            (width) =>
              !Number.isInteger(width) || Number(width) < 1 || Number(width) > MAX_COLUMN_WIDTH,
          ))
      ) {
        throw new HttpError(400, 'Table colwidth must contain positive integer widths.');
      }
      return;
    }
    case 'bulletList':
      assertAllowedAttributes(attrs, ['tight'], 'A bullet list');
      assertOptionalBoolean(attrs.tight, 'List tight');
      return;
    case 'orderedList':
      assertAllowedAttributes(attrs, ['start', 'tight', 'type'], 'An ordered list');
      assertOptionalBoolean(attrs.tight, 'List tight');
      assertOptionalOneOf(attrs.type, ORDERED_LIST_TYPES, 'Ordered-list type');
      if (
        attrs.start !== undefined &&
        (!Number.isInteger(attrs.start) ||
          Number(attrs.start) < 0 ||
          Number(attrs.start) > MAX_LIST_START)
      ) {
        throw new HttpError(400, 'Ordered-list start must be an integer from 0 to 999999999.');
      }
      return;
    case 'codeBlock':
      assertAllowedAttributes(attrs, ['language'], 'A code block');
      assertOptionalBoundedString(attrs.language, MAX_CODE_LANGUAGE, 'Code-block language');
      return;
    case 'documentBlock':
      assertAllowedAttributes(attrs, ['kind', 'ref'], 'A block');
      if (!isDocumentBlockKind(attrs.kind) || !isDocumentBlockRef(attrs.ref)) {
        throw new HttpError(400, 'A block must name its kind and its ref.');
      }
      return;
    case 'mention':
      assertAllowedAttributes(attrs, ['username'], 'A mention');
      if (!isMentionHandle(attrs.username)) {
        throw new HttpError(400, 'A mention must name a handle.');
      }
      return;
    default:
      assertAllowedAttributes(attrs, [], `A ${String(node.type)} node`);
  }
}

function assertDocumentMarkAttributes(mark: Record<string, unknown>): void {
  const attrs = documentAttributes(mark);
  switch (mark.type) {
    case 'link':
      assertAllowedAttributes(attrs, ['href', 'target', 'rel', 'class', 'title'], 'A link');
      assertOptionalBoundedString(attrs.title, MAX_TITLE, 'Link title');
      assertSafeLinkHref(attrs.href);
      assertOptionalOneOf(attrs.target, ['_blank', '_self'], 'Link target');
      assertOptionalBoundedString(attrs.rel, 200, 'Link rel');
      if (typeof attrs.rel === 'string' && !/^[a-z -]*$/i.test(attrs.rel)) {
        throw new HttpError(400, 'Link rel contains unsupported characters.');
      }
      assertOptionalBoundedString(attrs.class, 200, 'Link class');
      if (typeof attrs.class === 'string' && !/^[a-z0-9 _-]*$/i.test(attrs.class)) {
        throw new HttpError(400, 'Link class contains unsupported characters.');
      }
      return;
    case 'textStyle':
    case 'highlight':
      assertAllowedAttributes(attrs, ['color'], `A ${String(mark.type)} mark`);
      assertSafeColor(attrs.color);
      return;
    default:
      assertAllowedAttributes(attrs, [], `A ${String(mark.type)} mark`);
  }
}

function assertDocumentJsonNode(value: unknown, depth: number, counter: { value: number }): void {
  if (!isRecord(value) || typeof value.type !== 'string' || !DOCUMENT_NODE_TYPES.has(value.type)) {
    throw new HttpError(400, 'contentJson contains an unsupported document node.');
  }
  counter.value += 1;
  if (counter.value > MAX_DOCUMENT_JSON_NODES || depth > MAX_DOCUMENT_JSON_DEPTH) {
    throw new HttpError(400, TOO_LARGE);
  }
  if (value.type === 'text' && typeof value.text !== 'string') {
    throw new HttpError(400, 'A contentJson text node must contain text.');
  }
  assertDocumentNodeAttributes(value);
  if ('content' in value) {
    if (!Array.isArray(value.content)) {
      throw new HttpError(400, 'contentJson node content must be an array.');
    }
    for (const child of value.content) assertDocumentJsonNode(child, depth + 1, counter);
  }
  if ('marks' in value) {
    if (!Array.isArray(value.marks)) {
      throw new HttpError(400, 'contentJson node marks must be an array.');
    }
    for (const mark of value.marks) {
      if (!isRecord(mark) || typeof mark.type !== 'string' || !DOCUMENT_MARK_TYPES.has(mark.type)) {
        throw new HttpError(400, 'contentJson contains an unsupported document mark.');
      }
      assertDocumentMarkAttributes(mark);
    }
  }
}

export function assertValidDocumentContentJson(
  value: Record<string, unknown> | null | undefined,
): void {
  if (value == null) return;
  if (!isRecord(value) || value.type !== 'doc') {
    throw new HttpError(400, 'contentJson must be a Tiptap document object.');
  }
  assertJsonByteSize(value, MAX_DOCUMENT_JSON_BYTES, 'contentJson', TOO_LARGE);
  assertDocumentJsonNode(value, 0, { value: 0 });
}

// The editor JSON written with a page's Markdown: a page written as Markdown alone gets its JSON
// here, so that its readers convert nothing.
function withStoredJson(
  content: string | undefined,
  contentJson: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null | undefined {
  return contentJson || content === undefined ? contentJson : documentJsonOf(content);
}

// The editor JSON of a page's Markdown. A page the editor could not open is refused, and one whose
// HTML has more nodes than a save reads is refused before ProseMirror reads it.
function documentJsonOf(content: string): Record<string, unknown> {
  const json = storable(markdownToDocumentJson(content, MAX_SAVED_HTML_NODES));
  if (!json) throw new HttpError(400, TOO_LARGE);
  assertValidDocumentContentJson(json);
  return json;
}

function assertValidMetadata(value: Record<string, unknown> | undefined): void {
  if (value === undefined) return;
  if (!isRecord(value)) throw new HttpError(400, 'metadata must be an object.');
  assertJsonByteSize(value, MAX_DOCUMENT_METADATA_BYTES, 'metadata');
}

// The access a page takes when it moves under `parentId`, or null when it keeps its own. Moving a
// public page under a private one closes it, which anyone who may move it can do. A private page
// that would open to other people this way moves only by its owner's hand.
async function parentMoveAccess(
  executor: Executor,
  page: { id: number; isPrivate: boolean; ownerUserId: string | null },
  parentId: number | null,
  userId: string,
): Promise<{ members: string[]; closes: boolean } | null> {
  const members = await parentAccess(executor, parentId, page.ownerUserId);
  if (members === null) return null;
  if (!page.isPrivate) return { members, closes: true };
  if (sameMembers(members, await memberIdsOf(executor, page.id))) return null;
  if (page.ownerUserId !== userId) {
    throw new HttpError(403, 'Only the page owner can move it under a page with other access.');
  }
  return { members, closes: false };
}

// A private page below a public one keeps the access its owner chose, and the pages below it take
// that access. Closing the public page under a private parent passes the parent's audience down
// to such a page. Only the closed page's owner may do that to one someone else owns: anyone else
// would open it to people its owner did not choose, themselves included.
async function assertClosesOnlyOwnSubpages(
  executor: Executor,
  page: { id: number; ownerUserId: string | null },
  userId: string,
): Promise<void> {
  if (page.ownerUserId === userId) return;
  const [foreign] = await executor.execute(sql`
    with recursive below as (
      select id, is_private, owner_user_id from ${projectDocument} where parent_id = ${page.id}
      union all
      select child.id, child.is_private, child.owner_user_id
      from ${projectDocument} child join below parent on child.parent_id = parent.id
      where not parent.is_private
    )
    select 1 from below where is_private and owner_user_id is distinct from ${userId} limit 1
  `);
  if (foreign) {
    throw new HttpError(
      403,
      "Only the page owner can move it under a private page: someone else's private page is below it.",
    );
  }
}

export async function updateDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  input: {
    version: number;
    title?: string;
    content?: string;
    contentJson?: Record<string, unknown> | null;
    icon?: string | null;
    cover?: string | null;
    coverPosition?: number;
    metadata?: Record<string, unknown>;
    fullWidth?: boolean;
    parentId?: number | null;
    position?: number;
    previousSiblingId?: number | null;
    nextSiblingId?: number | null;
  },
): Promise<DocumentRow | null> {
  assertValidDocumentContentJson(input.contentJson);
  assertValidMetadata(input.metadata);
  const contentJson = withStoredJson(input.content, input.contentJson);
  const cover = coverOf(input.cover);
  let mentionedBefore: string[] = [];
  const document = await db.transaction(async (tx) => {
    const anchoredMove = input.previousSiblingId !== undefined || input.nextSiblingId !== undefined;
    if (anchoredMove && (input.parentId === undefined || input.position === undefined)) {
      throw new HttpError(400, 'An anchored move requires parentId and position.');
    }
    if (input.position !== undefined && !Number.isFinite(input.position)) {
      throw new HttpError(400, 'Document position must be finite.');
    }
    const current = await selectDocument(tx, space, documentId, userId);
    if (!current) return null;
    mentionedBefore = documentMentionHandles(current);
    await lockDocumentActors(tx, [userId, current.ownerUserId]);
    if (input.parentId !== undefined || input.position !== undefined) {
      await lockDocumentTrees(tx, [space]);
    }
    assertExpectedVersion(current, input.version);
    assertActive(current);
    assertUnlocked(current);
    // Without content, a null contentJson stands for the stored Markdown's JSON, as with content.
    const storedJson =
      contentJson === null && input.content === undefined
        ? withStoredJson(current.content, null)
        : contentJson;
    if (input.parentId !== undefined) {
      await assertValidParent(tx, space, documentId, input.parentId, userId);
    }
    const access =
      input.parentId === undefined || input.parentId === current.parentId
        ? null
        : await parentMoveAccess(tx, current, input.parentId, userId);
    if (access?.closes) await assertClosesOnlyOwnSubpages(tx, current, userId);
    const movePlan = anchoredMove
      ? await planDocumentMove(
          tx,
          space,
          documentId,
          userId,
          input.parentId!,
          input.previousSiblingId ?? null,
          input.nextSiblingId ?? null,
        )
      : null;
    const [row] = await tx
      .update(projectDocument)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.content !== undefined ? { content: input.content } : {}),
        ...(storedJson !== undefined ? { contentJson: storedJson } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(cover !== undefined ? { cover } : {}),
        ...(input.coverPosition !== undefined ? { coverPosition: input.coverPosition } : {}),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        ...(input.fullWidth !== undefined ? { fullWidth: input.fullWidth } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.position !== undefined ? { position: movePlan?.position ?? input.position } : {}),
        ...(access?.closes ? { isPrivate: true, ...revokedDocumentShare } : {}),
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(
        and(
          eq(projectDocument.id, documentId),
          inSpace(space),
          eq(projectDocument.version, input.version),
        ),
      )
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    if (input.content !== undefined || input.contentJson !== undefined) {
      await tx
        .update(documentComment)
        .set({ orphaned: true })
        .where(and(eq(documentComment.documentId, documentId), isNotNull(documentComment.from)));
    }
    if (access) {
      await replaceMembers(tx, documentId, access.members);
      await applyAccessToSubpages(tx, documentId, current.isPrivate);
    }
    if (movePlan) await applySiblingPositions(tx, space, documentId, movePlan);
    return mapDocumentForUser(tx, row, userId);
  });
  if (document && (input.content !== undefined || input.contentJson !== undefined)) {
    await fanOutTextMentions({
      space,
      documentId,
      before: mentionedBefore,
      after: documentMentionHandles(document),
      actorUserId: userId,
    });
  }
  return document;
}

// The page, when the caller owns it or manages its space and the page is public.
async function ownedDocument(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  userId: string,
  manage: boolean,
) {
  const current = await selectDocument(executor, space, documentId, userId);
  if (!current) return null;
  if (current.ownerUserId !== userId && !(manage && !current.isPrivate)) {
    throw new HttpError(403, 'Only the document owner can change this setting.');
  }
  return current;
}

export async function setDocumentAccess(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  isPrivate: boolean,
  // Replaces who a private page is shared with; left out, the list stays. A public
  // page has none.
  memberIds?: string[],
): Promise<DocumentRow | null> {
  // Read before the transaction: inside it, a pool query can wait forever for a connection.
  const grantable = isPrivate && memberIds?.length ? await spaceShareCandidateIds(space) : [];
  return db.transaction(async (tx) => {
    // Lock the owner before the page can become private. Account deletion then
    // either sees and removes the committed private row, or finishes first and
    // this request stops without creating an ownerless private page.
    const visible = await selectDocument(tx, space, documentId, userId);
    if (!visible) return null;
    await lockDocumentActors(tx, [userId, visible.ownerUserId, ...(memberIds ?? [])]);
    const current = await ownedDocument(tx, space, documentId, userId, false);
    if (!current) return null;
    assertExpectedVersion(current, version);
    assertActive(current);
    if ((await parentAccess(tx, current.parentId, current.ownerUserId)) !== null) {
      throw new HttpError(
        409,
        'This page opens to everyone who opens its parent page. Change the parent page instead.',
      );
    }
    const shared = await memberIdsOf(tx, documentId);
    let members: string[] | undefined;
    if (!isPrivate) members = [];
    else if (memberIds) members = sharedMemberIds(grantable, userId, memberIds, shared);
    const sameMembers =
      members === undefined ||
      (members.length === shared.length && members.every((id) => shared.includes(id)));
    if (current.isPrivate === isPrivate && sameMembers) {
      return mapDocumentForUser(tx, current, userId);
    }
    const [row] = await tx
      .update(projectDocument)
      .set({
        isPrivate,
        ...(isPrivate ? revokedDocumentShare : {}),
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(eq(projectDocument.id, documentId), eq(projectDocument.version, version)))
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    // After the versioned update, which holds the page's row: two requests at once
    // cannot both write the list.
    if (members) await replaceMembers(tx, documentId, members);
    await applyAccessToSubpages(tx, documentId, current.isPrivate);
    return mapDocumentForUser(tx, row, userId);
  });
}

export async function transferDocumentOwnership(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  ownerUserId: string,
  manage: boolean,
): Promise<DocumentRow | null> {
  return db.transaction(async (tx) => {
    const visible = await selectDocument(tx, space, documentId, userId);
    if (!visible) return null;
    await lockDocumentActors(tx, [userId, visible.ownerUserId, ownerUserId]);
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertExpectedVersion(current, version);
    if (!(await isSpaceMember(tx, space, ownerUserId))) {
      throw new HttpError(400, 'The new document owner must be able to read these Docs.');
    }
    if (current.ownerUserId === ownerUserId) return mapDocumentForUser(tx, current, userId);
    await tx
      .delete(projectDocumentMember)
      .where(
        and(
          eq(projectDocumentMember.documentId, documentId),
          eq(projectDocumentMember.userId, ownerUserId),
        ),
      );
    const [row] = await tx
      .update(projectDocument)
      .set({
        ownerUserId,
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(eq(projectDocument.id, documentId), eq(projectDocument.version, version)))
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    const inherited = await parentAccess(tx, row.parentId, ownerUserId);
    if (inherited) await replaceMembers(tx, documentId, inherited);
    if (row.isPrivate) await applyAccessToSubpages(tx, documentId, true);
    return mapDocumentForUser(tx, row, userId);
  });
}

export async function setDocumentLocked(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  isLocked: boolean,
  manage: boolean,
): Promise<DocumentRow | null> {
  return db.transaction(async (tx) => {
    const visible = await selectDocument(tx, space, documentId, userId);
    if (!visible) return null;
    await lockDocumentActors(tx, [userId, visible.ownerUserId]);
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertExpectedVersion(current, version);
    assertActive(current);
    if (current.isLocked === isLocked) return mapDocumentForUser(tx, current, userId);
    const [row] = await tx
      .update(projectDocument)
      .set({
        isLocked,
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(eq(projectDocument.id, documentId), eq(projectDocument.version, version)))
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    return mapDocumentForUser(tx, row, userId);
  });
}

// A page and the subpages that go with it: the caller's own, and with `withPublic` the public ones
// and those that take a private page's access from it. A page only shared with the caller stays.
export async function documentSubtreeIds(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  userId: string,
  withPublic: boolean,
): Promise<number[]> {
  const rows = await executor
    .select({
      id: projectDocument.id,
      parentId: projectDocument.parentId,
      isPrivate: projectDocument.isPrivate,
      ownerUserId: projectDocument.ownerUserId,
    })
    .from(projectDocument)
    .where(inSpace(space));
  const privateIds = new Set(rows.filter((row) => row.isPrivate).map((row) => row.id));
  const ids = new Set<number>([documentId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (row.parentId === null || !ids.has(row.parentId) || ids.has(row.id)) continue;
      const goes =
        row.ownerUserId === userId ||
        (withPublic && (!row.isPrivate || privateIds.has(row.parentId)));
      if (goes) {
        ids.add(row.id);
        changed = true;
      }
    }
  }
  return [...ids];
}

export async function archiveDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  manage: boolean,
): Promise<DocumentRow | null> {
  return db.transaction(async (tx) => {
    await lockSpaceDocumentActors(tx, space, userId);
    await lockDocumentTrees(tx, [space]);
    await tx.execute(
      sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${documentId} and ${inSpace(space)} for update`,
    );
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertExpectedVersion(current, version);
    assertActive(current);
    assertUnlocked(current);
    const ids = await documentSubtreeIds(tx, space, documentId, userId, true);
    const [row] = await tx
      .update(projectDocument)
      .set({
        archivedAt: sql`now()`,
        archivedByAncestorId: null,
        archivedByUserId: userId,
        // An archived page has no public link, and restoring it does not bring the link back.
        ...revokedDocumentShare,
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(
        and(
          eq(projectDocument.id, documentId),
          eq(projectDocument.version, version),
          isNull(projectDocument.archivedAt),
        ),
      )
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    const descendantIds = ids.filter((id) => id !== documentId);
    if (descendantIds.length > 0) {
      await tx
        .update(projectDocument)
        .set({
          archivedAt: sql`now()`,
          archivedByAncestorId: documentId,
          archivedByUserId: userId,
          ...revokedDocumentShare,
          updatedByUserId: userId,
          updatedAt: sql`now()`,
          version: sql`${projectDocument.version} + 1`,
        })
        .where(and(inArray(projectDocument.id, descendantIds), isNull(projectDocument.archivedAt)));
    }
    return mapDocumentForUser(tx, row, userId);
  });
}

// Moves a page with its subpages to another space of its workspace. Pins are ordered per space,
// so they are dropped, and so are the links to work items outside the new space. A link to an
// initiative stays: the page stays in its workspace. The public link is revoked: the new space's
// sharing settings and issues never applied to it. A private page stays shared only with people
// who may read the new space, and one placed under a private page takes that page's access. A
// subpage the caller may not move by itself stays where it was, at the top level. The page leaves
// every reader of the old space, so it takes the rights an archive takes.
export async function moveDocumentToSpace(input: {
  space: DocumentSpace;
  target: DocumentSpace;
  documentId: number;
  userId: string;
  manage: boolean;
  parentId: number | null;
  previousSiblingId: number | null;
  nextSiblingId: number | null;
  version: number;
}): Promise<{ document: DocumentRow; movedIds: number[]; canceledRunIds: number[] } | null> {
  const { space, target, documentId, userId } = input;
  if (sameSpace(space, target)) throw new HttpError(400, 'The document is already in this space');
  if (space.workspaceId !== target.workspaceId) {
    throw new HttpError(400, 'A document can only move within its workspace');
  }
  // Read before the transaction: inside it, a pool query can wait forever for a connection.
  const readers = await spaceShareCandidateIds(target);
  return db.transaction(async (tx) => {
    const visible = await selectDocument(tx, space, documentId, userId);
    if (!visible) return null;
    await lockDocumentActors(tx, [userId, visible.ownerUserId]);
    await lockDocumentTrees(tx, [space, target]);
    // Locked before the first write bumps the Docs revision, which a save of the page waits for
    // while it holds this row.
    await tx.execute(
      sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${documentId} and ${inSpace(space)} for update`,
    );
    const current = await ownedDocument(tx, space, documentId, userId, input.manage);
    if (!current) return null;
    assertExpectedVersion(current, input.version);
    assertActive(current);
    assertUnlocked(current);
    await assertValidParent(tx, target, documentId, input.parentId, userId);
    const access = await parentMoveAccess(tx, current, input.parentId, userId);
    const plan = await planDocumentMove(
      tx,
      target,
      documentId,
      userId,
      input.parentId,
      input.previousSiblingId,
      input.nextSiblingId,
    );
    // Only who manages the space may move someone else's page, as only they may archive it.
    const ids = await documentSubtreeIds(tx, space, documentId, userId, input.manage);

    const leftBehind = await tx
      .select({ id: projectDocument.id })
      .from(projectDocument)
      .where(
        and(
          inSpace(space),
          inArray(projectDocument.parentId, ids),
          notInArray(projectDocument.id, ids),
        ),
      );
    const topPosition = await nextPosition(tx, space, null);
    for (const [index, page] of leftBehind.entries()) {
      await tx
        .update(projectDocument)
        .set({
          parentId: null,
          position: topPosition + index * 1024,
          updatedByUserId: userId,
          updatedAt: sql`now()`,
          version: sql`${projectDocument.version} + 1`,
        })
        .where(eq(projectDocument.id, page.id));
    }

    await tx
      .delete(projectDocumentIssue)
      .where(
        and(
          inArray(projectDocumentIssue.documentId, ids),
          notInArray(projectDocumentIssue.issueId, linkableIssueIds(target)),
        ),
      );
    await tx
      .delete(projectDocumentMember)
      .where(
        and(
          inArray(projectDocumentMember.documentId, ids),
          readers.length > 0 ? notInArray(projectDocumentMember.userId, readers) : undefined,
        ),
      );
    const canceledRuns = await tx
      .update(agentRun)
      .set({ status: 'canceled', executionStartedAt: null, finishedAt: sql`now()` })
      .where(and(inArray(agentRun.documentId, ids), eq(agentRun.status, 'pending')))
      .returning({ id: agentRun.id });

    const movedColumns = {
      ...target,
      isPinned: false,
      pinPosition: null,
      ...revokedDocumentShare,
    };

    const [row] = await tx
      .update(projectDocument)
      .set({
        ...movedColumns,
        ...(access?.closes ? { isPrivate: true } : {}),
        parentId: input.parentId,
        position: plan.position,
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(eq(projectDocument.id, documentId), eq(projectDocument.version, input.version)))
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }

    // A subpage only changes space: rebalance mode keeps that out of its history. The update of
    // the page above already told both spaces' Docs.
    const descendantIds = ids.filter((id) => id !== documentId);
    if (descendantIds.length > 0) {
      await tx.execute(sql`select set_config('app.document_rebalance', 'true', true)`);
      await tx
        .update(projectDocument)
        .set(movedColumns)
        .where(inArray(projectDocument.id, descendantIds));
    }
    // Last, so the inbox revisions are taken after the Docs ones. A notification goes only to
    // those who may read the page where it is now.
    await tx
      .delete(notification)
      .where(
        and(
          inArray(notification.documentId, ids),
          readers.length > 0 ? notInArray(notification.userId, readers) : undefined,
        ),
      );
    await tx
      .update(notification)
      .set({ projectId: target.projectId, workspaceId: target.workspaceId })
      .where(inArray(notification.documentId, ids));
    if (access) await replaceMembers(tx, documentId, access.members);
    await applyAccessToSubpages(tx, documentId, current.isPrivate);
    await applySiblingPositions(tx, target, documentId, plan);
    return {
      document: await mapDocumentForUser(tx, row, userId),
      movedIds: ids,
      canceledRunIds: canceledRuns.map((run) => run.id),
    };
  });
}

// The space that holds a page now, for a link that names where it was, with the segments web
// paths name it by: its workspace, its team and its project.
export async function documentLocation(space: DocumentSpace) {
  const [row] = await db
    .select({
      workspaceSlug: workspace.slug,
      teamRef:
        space.teamId === null
          ? sql<null>`null`
          : sql<string>`coalesce(${team.slug}, ${team.id}::text)`,
      projectRef: space.projectId === null ? sql<null>`null` : projectRefSql,
    })
    .from(workspace)
    .leftJoin(team, eq(team.id, space.teamId ?? 0))
    .leftJoin(project, eq(project.id, space.projectId ?? 0))
    .where(eq(workspace.id, space.workspaceId));
  return row ? { ...space, ...row } : null;
}

export async function restoreDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  manage: boolean,
): Promise<DocumentRow | null> {
  return db.transaction(async (tx) => {
    await lockSpaceDocumentActors(tx, space, userId);
    await lockDocumentTrees(tx, [space]);
    await tx.execute(
      sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${documentId} and ${inSpace(space)} for update`,
    );
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertExpectedVersion(current, version);
    if (current.archivedAt === null) {
      throw new HttpError(409, 'This document is not archived.');
    }
    const archiveBatchId = current.archivedByAncestorId ?? documentId;
    const ids = await documentSubtreeIds(tx, space, documentId, userId, true);
    let detachFromParent = false;
    if (current.parentId !== null) {
      // A parent the caller cannot see still holds the page, as it does an active subpage of
      // theirs: at the top level the page would leave the access the parent gives it.
      const [parent] = await tx
        .select({ archivedAt: projectDocument.archivedAt })
        .from(projectDocument)
        .where(eq(projectDocument.id, current.parentId));
      detachFromParent = !parent || parent.archivedAt !== null;
    }
    const [row] = await tx
      .update(projectDocument)
      .set({
        archivedAt: null,
        archivedByAncestorId: null,
        archivedByUserId: null,
        ...(detachFromParent ? { parentId: null } : {}),
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(
        and(
          eq(projectDocument.id, documentId),
          eq(projectDocument.version, version),
          isNotNull(projectDocument.archivedAt),
        ),
      )
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    const descendantIds = ids.filter((id) => id !== documentId);
    if (descendantIds.length > 0) {
      await tx
        .update(projectDocument)
        .set({
          archivedAt: null,
          archivedByAncestorId: null,
          archivedByUserId: null,
          updatedByUserId: userId,
          updatedAt: sql`now()`,
          version: sql`${projectDocument.version} + 1`,
        })
        .where(
          and(
            inArray(projectDocument.id, descendantIds),
            eq(projectDocument.archivedByAncestorId, archiveBatchId),
            isNotNull(projectDocument.archivedAt),
          ),
        );
    }
    return mapDocumentForUser(tx, row, userId);
  });
}

export async function duplicateDocument(input: {
  space: DocumentSpace;
  documentId: number;
  userId: string;
  version: number;
  title?: string;
  parentId?: number | null;
}): Promise<DocumentRow | null> {
  const { space } = input;
  const copiedObjectKeys: string[] = [];
  try {
    return await db.transaction(async (tx) => {
      await lockDocumentQuota(tx, space);
      await lockDocumentActor(tx, input.userId);
      await lockDocumentTrees(tx, [space]);
      await tx.execute(
        sql`select 1 from ${projectDocument} where ${projectDocument.id} = ${input.documentId} and ${inSpace(space)} for share`,
      );
      const source = await selectDocument(tx, space, input.documentId, input.userId);
      if (!source) return null;
      assertExpectedVersion(source, input.version);
      const parentId =
        input.parentId === undefined
          ? await usableRevisionParent(tx, space, null, source.parentId, input.userId)
          : input.parentId;
      if (input.parentId !== undefined) {
        await assertValidParent(tx, space, null, parentId, input.userId);
      }
      const inherited = await parentAccess(tx, parentId, input.userId);
      const [row] = await tx
        .insert(projectDocument)
        .values({
          ...space,
          parentId,
          title: input.title ?? `${source.title || 'Untitled'} (Copy)`,
          content: source.content,
          contentJson: source.contentJson,
          icon: source.icon,
          cover: source.cover,
          coverPosition: source.coverPosition,
          metadata: source.metadata,
          fullWidth: source.fullWidth,
          isPrivate: inherited !== null || source.isPrivate,
          position: await nextPosition(tx, space, parentId),
          ownerUserId: input.userId,
          createdByUserId: input.userId,
          updatedByUserId: input.userId,
        })
        .returning();
      if (inherited) await replaceMembers(tx, row.id, inherited);
      const assets = await tx
        .select()
        .from(documentAsset)
        .where(eq(documentAsset.documentId, source.id));
      await assertDocumentCapacity(
        tx,
        space,
        assets.reduce((total, asset) => total + asset.sizeBytes, 0),
      );
      for (const asset of assets) {
        await assertAttachmentFileAllowed(asset.sizeBytes, asset.contentType, tx);
      }
      const publicIds = new Map<string, string>();
      for (const asset of assets) {
        const key = documentObjectKey(space, row.id, asset.filename);
        await cloneAttachmentObject(asset.s3Key, key, asset.contentType);
        copiedObjectKeys.push(key);
        const [copy] = await tx
          .insert(documentAsset)
          .values({
            documentId: row.id,
            uploadedByUserId: input.userId,
            s3Key: key,
            filename: asset.filename,
            contentType: asset.contentType,
            sizeBytes: asset.sizeBytes,
          })
          .returning({ publicId: documentAsset.publicId });
        publicIds.set(asset.publicId.toLowerCase(), copy.publicId);
      }
      if (publicIds.size > 0) {
        const [rewritten] = await tx
          .update(projectDocument)
          .set({
            content: replaceAssetReferences(row.content, source.id, row.id, publicIds),
            cover: replaceAssetReferences(row.cover, source.id, row.id, publicIds),
            contentJson: replaceAssetReferences(row.contentJson, source.id, row.id, publicIds),
          })
          .where(eq(projectDocument.id, row.id))
          .returning();
        return mapDocumentForUser(tx, rewritten, input.userId);
      }
      return mapDocumentForUser(tx, row, input.userId);
    });
  } catch (error) {
    await Promise.all(copiedObjectKeys.map(deleteAttachmentObject));
    throw error;
  }
}

// Whether the user sees the page in the space: a private page is its owner's and its members'.
export async function seesDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<boolean> {
  return (await selectDocument(db, space, documentId, userId)) !== null;
}

// Where a page goes among the pinned pages: right after one, right before one, or between
// the two it is dropped between.
interface DocumentPinPlacement {
  afterId?: number;
  beforeId?: number;
}

// A new pin goes last. Pin writes take the space's tree lock, so two of them cannot
// read the same order.
export async function setDocumentPinned(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  isPinned: boolean,
  placement: DocumentPinPlacement = {},
): Promise<{ isPinned: boolean } | null> {
  const placed = placement.afterId !== undefined || placement.beforeId !== undefined;
  if (placed && !isPinned) {
    throw new HttpError(400, 'Only a pinned page can take a place among the pinned pages.');
  }
  if (placement.afterId === documentId || placement.beforeId === documentId) {
    throw new HttpError(400, 'A document cannot be its own pin anchor.');
  }
  return db.transaction(async (tx) => {
    await lockDocumentTrees(tx, [space]);
    const current = await selectDocument(tx, space, documentId, userId);
    if (!current) return null;
    if (!isPinned) {
      await tx
        .update(projectDocument)
        .set({ isPinned: false, pinPosition: null })
        .where(eq(projectDocument.id, documentId));
      return { isPinned };
    }
    assertActive(current);
    if (current.isPrivate) throw new HttpError(400, 'A private document cannot be pinned.');
    if (placed) {
      // A move is for a page that is still pinned. One unpinned since the mover read the list
      // stays unpinned: the move must not pin it again for everyone.
      if (!current.isPinned) {
        throw new HttpError(409, 'The pinned pages changed elsewhere. Reload them before moving.');
      }
      await placePinnedDocument(tx, space, documentId, placement);
    } else if (!current.isPinned) {
      const [last] = await tx
        .select({ value: sql<number>`coalesce(max(${projectDocument.pinPosition}), 0)` })
        .from(projectDocument)
        .where(inSpace(space));
      await tx
        .update(projectDocument)
        .set({ isPinned: true, pinPosition: Number(last?.value ?? 0) + 1024 })
        .where(eq(projectDocument.id, documentId));
    }
    return { isPinned };
  });
}

// Places a pinned page between its pinned neighbours, as a tree move does among siblings. A pin
// hidden while its page is private or archived keeps its place among the others, but only a pin
// every reader of the space sees can be an anchor.
async function placePinnedDocument(
  executor: Executor,
  space: DocumentSpace,
  documentId: number,
  { afterId, beforeId }: DocumentPinPlacement,
): Promise<void> {
  const pinned = (
    await executor
      .select({
        id: projectDocument.id,
        // Set on every pinned page: project_document_pin_position_check.
        position: sql<number>`${projectDocument.pinPosition}`,
        isPrivate: projectDocument.isPrivate,
        archivedAt: projectDocument.archivedAt,
      })
      .from(projectDocument)
      .where(and(inSpace(space), eq(projectDocument.isPinned, true)))
      .orderBy(asc(projectDocument.pinPosition), asc(projectDocument.id))
  ).filter((page) => page.id !== documentId);
  const shownIndex = (id: number | undefined) =>
    pinned.findIndex((page) => page.id === id && !page.isPrivate && page.archivedAt === null);
  const afterIndex = shownIndex(afterId);
  const beforeIndex = shownIndex(beforeId);
  if (
    (afterId !== undefined && afterIndex < 0) ||
    (beforeId !== undefined && beforeIndex < 0) ||
    (afterId !== undefined && beforeId !== undefined && afterIndex >= beforeIndex)
  ) {
    throw new HttpError(409, 'The pinned pages changed elsewhere. Reload them before moving.');
  }
  const index = afterId !== undefined ? afterIndex + 1 : beforeIndex;
  const position = safeDocumentPosition(pinned[index - 1], pinned[index], pinned);
  await executor
    .update(projectDocument)
    .set({ pinPosition: position ?? (index + 1) * 1024 })
    .where(eq(projectDocument.id, documentId));
  if (position !== null) return;

  // No room is left between the two neighbours, so the other pins are numbered again. As in a
  // tree rebalance, that adds no page history and leaves the Docs revision to the write above.
  await executor.execute(sql`select set_config('app.document_rebalance', 'true', true)`);
  const cases = sql.join(
    pinned.map(
      (page, at) =>
        sql`when ${page.id} then ${(at < index ? at + 1 : at + 2) * 1024}::double precision`,
    ),
    sql` `,
  );
  await executor
    .update(projectDocument)
    .set({ pinPosition: sql`case ${projectDocument.id} ${cases} end` })
    .where(
      and(
        inSpace(space),
        inArray(
          projectDocument.id,
          pinned.map((page) => page.id),
        ),
      ),
    );
}

export async function listDocumentRevisions(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<DocumentRevisionSummaryRow[] | null> {
  const current = await selectDocument(db, space, documentId, userId);
  if (!current) return null;
  const rows = await db
    .select()
    .from(projectDocumentRevision)
    .where(
      and(
        eq(projectDocumentRevision.documentId, documentId),
        or(
          eq(projectDocumentRevision.isPrivate, false),
          eq(projectDocumentRevision.ownerUserId, userId),
        ),
      ),
    )
    .orderBy(desc(projectDocumentRevision.version));
  return rows.map(revisionSummaryOf);
}

export async function getDocumentRevision(
  space: DocumentSpace,
  documentId: number,
  revisionId: number,
  userId: string,
): Promise<DocumentRevisionRow | null> {
  const current = await selectDocument(db, space, documentId, userId);
  if (!current) return null;
  const [row] = await db
    .select()
    .from(projectDocumentRevision)
    .where(
      and(
        eq(projectDocumentRevision.id, revisionId),
        eq(projectDocumentRevision.documentId, documentId),
        or(
          eq(projectDocumentRevision.isPrivate, false),
          eq(projectDocumentRevision.ownerUserId, userId),
        ),
      ),
    );
  if (!row) return null;
  const [parent] =
    row.parentId === null
      ? []
      : await db
          .select({ id: parentPage.id })
          .from(parentPage)
          .where(
            and(
              eq(parentPage.id, row.parentId),
              inSpace(space, parentPage),
              documentVisibleTo(userId, parentPage),
            ),
          );
  return mapRevision({ ...row, parentId: parent?.id ?? null });
}

async function usableRevisionParent(
  executor: Executor,
  space: DocumentSpace,
  documentId: number | null,
  parentId: number | null,
  userId: string,
): Promise<number | null> {
  if (parentId === null) return null;
  try {
    await assertValidParent(executor, space, documentId, parentId, userId);
    return parentId;
  } catch (error) {
    if (error instanceof HttpError && error.status === 400) return null;
    throw error;
  }
}

export async function restoreDocumentRevision(
  space: DocumentSpace,
  documentId: number,
  revisionId: number,
  userId: string,
  version: number,
): Promise<DocumentRow | null> {
  return db.transaction(async (tx) => {
    const visible = await selectDocument(tx, space, documentId, userId);
    if (!visible) return null;
    await lockDocumentActors(tx, [userId, visible.ownerUserId]);
    await tx.execute(sql`select set_config('app.document_checkpoint', 'true', true)`);
    await lockDocumentTrees(tx, [space]);
    const current = await selectDocument(tx, space, documentId, userId);
    if (!current) return null;
    assertExpectedVersion(current, version);
    assertActive(current);
    assertUnlocked(current);
    const [revision] = await tx
      .select()
      .from(projectDocumentRevision)
      .where(
        and(
          eq(projectDocumentRevision.id, revisionId),
          eq(projectDocumentRevision.documentId, documentId),
          or(
            eq(projectDocumentRevision.isPrivate, false),
            eq(projectDocumentRevision.ownerUserId, userId),
          ),
        ),
      );
    if (!revision) throw new HttpError(404, 'Document revision not found');
    if (revision.isPrivate && (revision.ownerUserId !== userId || current.ownerUserId !== userId)) {
      throw new HttpError(403, 'Only the current document owner can restore a private revision.');
    }
    const parentId = await usableRevisionParent(tx, space, documentId, revision.parentId, userId);
    const access =
      parentId === current.parentId ? null : await parentMoveAccess(tx, current, parentId, userId);
    if (access?.closes) await assertClosesOnlyOwnSubpages(tx, current, userId);
    const closes = revision.isPrivate || access?.closes === true;
    const [row] = await tx
      .update(projectDocument)
      .set({
        parentId,
        title: revision.title,
        content: revision.content,
        contentJson: revision.contentJson,
        icon: revision.icon,
        cover: revision.cover,
        coverPosition: revision.coverPosition,
        metadata: revision.metadata,
        fullWidth: revision.fullWidth,
        position: revision.position,
        // A historical secret may never be restored into a public current row.
        // Restoring a public snapshot into a private page keeps the safer current
        // access level instead of unexpectedly publishing it.
        ...(closes ? { isPrivate: true, ...revokedDocumentShare } : {}),
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(eq(projectDocument.id, documentId), eq(projectDocument.version, version)))
      .returning();
    if (!row) {
      throw new HttpError(409, 'This document changed elsewhere. Reload it before continuing.');
    }
    await tx
      .update(documentComment)
      .set({ orphaned: true })
      .where(and(eq(documentComment.documentId, documentId), isNotNull(documentComment.from)));
    if (access) await replaceMembers(tx, documentId, access.members);
    await applyAccessToSubpages(tx, documentId, current.isPrivate);
    return mapDocumentForUser(tx, row, userId);
  });
}

export async function exportDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
): Promise<{
  filename: string;
  mimeType: 'text/markdown';
  content: string;
  version: number;
  exportedAt: string;
} | null> {
  const document = await getDocument(space, documentId, userId);
  if (!document) return null;
  const printableTitle = [...document.title.trim()]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? '-' : character;
    })
    .join('');
  const stem = printableTitle.replace(/[<>:"/\\|?*]/g, '-').slice(0, 120) || 'untitled';
  return {
    filename: `${stem}.md`,
    mimeType: 'text/markdown',
    content: document.content,
    version: document.version,
    exportedAt: iso(new Date()),
  };
}

export async function deleteDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  version: number,
  manage: boolean,
): Promise<string[] | null> {
  return db.transaction(async (tx) => {
    await lockDocumentQuota(tx, space);
    await lockSpaceDocumentActors(tx, space, userId);
    await lockDocumentTrees(tx, [space]);
    const current = await ownedDocument(tx, space, documentId, userId, manage);
    if (!current) return null;
    assertDeletable(current, version);
    // After this page is gone, a page of its archive batch, or a subpage in the batch of a page
    // above it, is out of that head's reach: the children move to the top level, out of reach of
    // a head above, and the foreign key empties archived_by_ancestor_id where this page is the
    // head. A restore or a move can leave part of this page's batch outside its subtree. Each
    // such part of a batch gets its top page as its head.
    await tx.execute(sql`
      with recursive tree as (
        select id from ${projectDocument} where parent_id = ${documentId}
        union all
        select page.id from ${projectDocument} page join tree on page.parent_id = tree.id
      ),
      scope as (
        select id from tree
        union
        select id from ${projectDocument} where archived_by_ancestor_id = ${documentId}
      ),
      batch as (
        select page.id, page.id as head, page.archived_by_ancestor_id as batch_id
        from ${projectDocument} page
        join scope on scope.id = page.id
        left join ${projectDocument} parent on parent.id = page.parent_id
        where page.archived_by_ancestor_id is not null
          and page.archived_by_ancestor_id not in (select id from tree)
          and (page.parent_id = ${documentId}
            or parent.archived_by_ancestor_id is distinct from page.archived_by_ancestor_id)
        union all
        select page.id, batch.head, batch.batch_id
        from ${projectDocument} page join batch on page.parent_id = batch.id
        where page.archived_by_ancestor_id = batch.batch_id
      )
      update ${projectDocument} page
      set archived_by_ancestor_id = nullif(batch.head, page.id)
      from batch
      where page.id = batch.id
    `);
    await tx
      .update(projectDocument)
      .set({
        parentId: null,
        updatedByUserId: userId,
        updatedAt: sql`now()`,
        version: sql`${projectDocument.version} + 1`,
      })
      .where(and(inSpace(space), eq(projectDocument.parentId, documentId)));
    const assets = await tx
      .select({ s3Key: documentAsset.s3Key })
      .from(documentAsset)
      .where(eq(documentAsset.documentId, documentId));
    const rows = await tx
      .delete(projectDocument)
      .where(
        and(
          eq(projectDocument.id, documentId),
          inSpace(space),
          eq(projectDocument.version, version),
        ),
      )
      .returning({ id: projectDocument.id });
    if (rows.length > 0) return assets.map((asset) => asset.s3Key);
    throw new HttpError(409, 'This document changed elsewhere. Reload it before deleting.');
  });
}
