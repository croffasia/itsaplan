import { db, projectDocument, projectDocumentMember, projectMember, user } from '@repo/db';
import { and, asc, eq, exists, inArray, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { HttpError } from '#shared/lib';
import { listAccessCandidates, type AccessCandidate } from '#modules/members/service';
import { spaceMemberIds, spaceReaderIds, type DocumentSpace } from './space';

type PageColumns = { id: AnyPgColumn; isPrivate: AnyPgColumn; ownerUserId: AnyPgColumn };
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// Who may open a page: everyone for a public page, and for a private page its owner
// and the members it is shared with. `page` is an alias of the table in a subquery.
export function documentVisibleTo(userId: string, page: PageColumns = projectDocument) {
  return or(
    eq(page.isPrivate, false),
    eq(page.ownerUserId, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(projectDocumentMember)
        .where(
          and(
            eq(projectDocumentMember.documentId, page.id),
            eq(projectDocumentMember.userId, userId),
          ),
        ),
    ),
  );
}

// The people a private page of the space can be shared with: the project's members, or the readers
// of a team space or the workspace space. Agents are left out: an agent's tools run as the agent
// for anyone who may run it, so sharing a page with one would open the page to all of them.
export async function listDocumentAccessCandidates(
  space: DocumentSpace,
): Promise<AccessCandidate[]> {
  if (space.projectId !== null) {
    const candidates = await listAccessCandidates(space.projectId, 'documents');
    return candidates.filter((candidate) => candidate.kind === 'member');
  }
  return candidatesOf(await spaceReaderIds(space));
}

// The people who may be picked to edit a team space or the workspace space.
export async function listSpaceEditorCandidates(space: DocumentSpace): Promise<AccessCandidate[]> {
  return candidatesOf(await spaceMemberIds(space));
}

async function candidatesOf(ids: string[]): Promise<AccessCandidate[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ userId: user.id, name: user.name, image: user.image })
    .from(user)
    .where(inArray(user.id, ids))
    .orderBy(asc(user.name));
  return rows.map((row) => ({ ...row, kind: 'member', canAccess: true }));
}

// The people a page of the space may be shared with.
export async function spaceShareCandidateIds(space: DocumentSpace): Promise<string[]> {
  return (await listDocumentAccessCandidates(space))
    .filter((candidate) => candidate.canAccess)
    .map((candidate) => candidate.userId);
}

// Whether the person belongs to the space: a project's member, whatever their role, or a reader
// of a team space or the workspace space.
export async function isSpaceMember(
  executor: Executor,
  space: DocumentSpace,
  userId: string,
): Promise<boolean> {
  if (space.projectId === null) return (await spaceReaderIds(space)).includes(userId);
  const [row] = await executor
    .select({ userId: projectMember.userId })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, space.projectId), eq(projectMember.userId, userId)));
  return row !== undefined;
}

// The list a page's owner asked for, as it is stored: without duplicates and without
// the owner. Adding someone who may not read the space's Docs is refused. Someone already on
// the list who has since lost that is dropped, so the owner can still save the list.
export async function sharedMemberIds(
  space: DocumentSpace,
  ownerUserId: string,
  requested: string[],
  current: string[],
): Promise<string[]> {
  const ids = [...new Set(requested)].filter((id) => id !== ownerUserId);
  if (ids.length === 0) return [];
  const grantable = new Set(await spaceShareCandidateIds(space));
  if (ids.some((id) => !grantable.has(id) && !current.includes(id))) {
    throw new HttpError(400, 'A page can only be shared with people who may read these Docs');
  }
  return ids.filter((id) => grantable.has(id));
}

// The columns that revoke a page's share link. A private page has no public link, so
// making a page private writes them too.
export const revokedDocumentShare = {
  shareToken: null,
  shareExpiresAt: null,
  shareIncludeChildren: false,
  shareIncludeIssues: false,
};

export function sameMembers(left: readonly string[], right: readonly string[]): boolean {
  const set = new Set(left);
  return set.size === new Set(right).size && right.every((id) => set.has(id));
}

async function membersByPage(executor: Executor, documentIds: number[]) {
  const byPage = new Map<number, string[]>(documentIds.map((id) => [id, []]));
  if (documentIds.length === 0) return byPage;
  const rows = await executor
    .select({ documentId: projectDocumentMember.documentId, userId: projectDocumentMember.userId })
    .from(projectDocumentMember)
    .where(inArray(projectDocumentMember.documentId, documentIds));
  for (const row of rows) byPage.get(row.documentId)!.push(row.userId);
  return byPage;
}

async function setMembers(executor: Executor, members: Map<number, string[]>): Promise<void> {
  if (members.size === 0) return;
  await executor
    .delete(projectDocumentMember)
    .where(inArray(projectDocumentMember.documentId, [...members.keys()]));
  const rows = [...members].flatMap(([documentId, userIds]) =>
    userIds.map((userId) => ({ documentId, userId })),
  );
  if (rows.length > 0) await executor.insert(projectDocumentMember).values(rows);
}

// Under a private page every subpage is private too and opens to everyone who opens that page,
// so its members are the parent's owner and members, the subpage's own owner left out. Null
// under a public page or at the top level, where a page has access of its own.
export async function parentAccess(
  executor: Executor,
  parentId: number | null,
  ownerUserId: string | null,
): Promise<string[] | null> {
  if (parentId === null) return null;
  const [parent] = await executor
    .select({ isPrivate: projectDocument.isPrivate, ownerUserId: projectDocument.ownerUserId })
    .from(projectDocument)
    .where(eq(projectDocument.id, parentId));
  if (!parent?.isPrivate) return null;
  const members = (await membersByPage(executor, [parentId])).get(parentId)!;
  return audienceOf(parent.ownerUserId, members).filter((userId) => userId !== ownerUserId);
}

type AccessNode = { id: number; wasPrivate: boolean; isPrivate: boolean; audience: string[] };

// Brings every page below a page in line with its access after it changed; `wasPrivate` is the
// page's access before. Below a private page every page takes its access, whatever access it had,
// and below a page opened to the space they open with it. Archived subpages follow too, so a
// restored page already has its parent's access. The changes go into no page history, as with a
// move to another space. A subpage is always in its parent's space.
export async function applyAccessToSubpages(
  executor: Executor,
  documentId: number,
  wasPrivate: boolean,
): Promise<void> {
  const [page] = await executor
    .select({ isPrivate: projectDocument.isPrivate, ownerUserId: projectDocument.ownerUserId })
    .from(projectDocument)
    .where(eq(projectDocument.id, documentId));
  if (!page || (!page.isPrivate && !wasPrivate)) return;
  await executor.execute(sql`select set_config('app.document_rebalance', 'true', true)`);
  const own = (await membersByPage(executor, [documentId])).get(documentId)!;
  let level: AccessNode[] = [
    {
      id: documentId,
      wasPrivate,
      isPrivate: page.isPrivate,
      audience: page.isPrivate ? audienceOf(page.ownerUserId, own) : [],
    },
  ];
  while (level.length > 0) {
    const parents = new Map(level.map((node) => [node.id, node]));
    const children = await executor
      .select({
        id: projectDocument.id,
        parentId: projectDocument.parentId,
        ownerUserId: projectDocument.ownerUserId,
        isPrivate: projectDocument.isPrivate,
      })
      .from(projectDocument)
      .where(inArray(projectDocument.parentId, [...parents.keys()]))
      .orderBy(projectDocument.position, projectDocument.id);
    const current = await membersByPage(
      executor,
      children.filter((child) => child.isPrivate).map((child) => child.id),
    );
    const closed: number[] = [];
    const opened: number[] = [];
    const members = new Map<number, string[]>();
    const next: AccessNode[] = [];
    for (const child of children) {
      const parent = parents.get(child.parentId!)!;
      if (!parent.isPrivate) {
        if (!child.isPrivate) continue;
        opened.push(child.id);
        members.set(child.id, []);
        next.push({ id: child.id, wasPrivate: true, isPrivate: false, audience: [] });
        continue;
      }
      const inherited = parent.audience.filter((userId) => userId !== child.ownerUserId);
      if (child.isPrivate && sameMembers(inherited, current.get(child.id)!)) continue;
      if (!child.isPrivate) closed.push(child.id);
      members.set(child.id, inherited);
      next.push({
        id: child.id,
        wasPrivate: child.isPrivate,
        isPrivate: true,
        audience: audienceOf(child.ownerUserId, inherited),
      });
    }
    if (closed.length > 0) {
      await executor
        .update(projectDocument)
        .set({ isPrivate: true, ...revokedDocumentShare })
        .where(inArray(projectDocument.id, closed));
    }
    if (opened.length > 0) {
      await executor
        .update(projectDocument)
        .set({ isPrivate: false })
        .where(inArray(projectDocument.id, opened));
    }
    await setMembers(executor, members);
    level = next;
  }
}

function audienceOf(ownerUserId: string | null, members: string[]): string[] {
  return [...new Set([ownerUserId, ...members])].filter((id): id is string => id !== null);
}
