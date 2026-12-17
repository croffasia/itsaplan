import {
  db,
  initiative,
  issue,
  project,
  projectDocument,
  projectDocumentInitiative,
  projectDocumentIssue,
  team,
} from '@repo/db';
import { and, asc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { documentVisibleTo } from './access';
import {
  getSpaceAccess,
  inSpace,
  inSpaces,
  teamSpace,
  workspaceSpace,
  type DocumentSpace,
} from './space';
import { HttpError } from '#shared/lib';
import { projectAccesses } from '#shared/access';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { hasPermission } from '#shared/permissions';
import { issueSources } from '#modules/issues/sources';
import {
  initiativeReach,
  reachableFromProject,
  visibleInitiatives,
} from '#modules/initiatives/access';
import { projectRefSql } from '#modules/teams/ref';

export interface DocumentIssueLinkRow {
  issueId: number;
  projectId: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  archived: boolean;
  createdAt: string;
  source: string | null;
}

export interface DocumentInitiativeLinkRow {
  initiativeId: number;
  title: string;
  createdAt: string;
}

// The same shape serves both owners: a Docs page linked to an issue and one
// linked to an initiative are rendered by the same list. The page's space opens it.
export interface IssueDocumentLinkRow {
  documentId: number;
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
  title: string;
  icon: string | null;
  isPrivate: boolean;
  archived: boolean;
  createdAt: string;
}

const documentLinkColumns = {
  documentId: projectDocument.id,
  workspaceId: projectDocument.workspaceId,
  teamId: projectDocument.teamId,
  projectId: projectDocument.projectId,
  title: projectDocument.title,
  icon: projectDocument.icon,
  isPrivate: projectDocument.isPrivate,
  archivedAt: projectDocument.archivedAt,
};

function documentLinkRow(row: {
  documentId: number;
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
  title: string;
  icon: string | null;
  isPrivate: boolean;
  archivedAt: Date | null;
  createdAt: Date;
}): IssueDocumentLinkRow {
  return {
    documentId: row.documentId,
    workspaceId: row.workspaceId,
    teamId: row.teamId,
    projectId: row.projectId,
    title: row.title,
    icon: row.icon,
    isPrivate: row.isPrivate,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function visibleDocument(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  tx: Pick<typeof db, 'select'> = db,
) {
  const [document] = await tx
    .select({
      id: projectDocument.id,
      title: projectDocument.title,
      icon: projectDocument.icon,
      isPrivate: projectDocument.isPrivate,
      archivedAt: projectDocument.archivedAt,
    })
    .from(projectDocument)
    .where(and(eq(projectDocument.id, documentId), inSpace(space), documentVisibleTo(userId)))
    .limit(1);
  return document ?? null;
}

// The work items a page of the space links: of its project, of its team's projects, or of the
// workspace's projects. Read with `issue`, `project` and `team` joined.
function issueOfSpace(space: DocumentSpace): SQL {
  if (space.projectId !== null) return eq(issue.projectId, space.projectId);
  if (space.teamId !== null) return eq(project.teamId, space.teamId);
  return eq(team.workspaceId, space.workspaceId);
}

// The ids of the work items a page of the space may link, as a subquery.
export function linkableIssueIds(space: DocumentSpace) {
  return db
    .select({ id: issue.id })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(issueOfSpace(space));
}

// The projects among projectIds whose work items the user may read, or edit, as this request may:
// an internal agent's run keeps to its own projects and an MCP call to the projects open to MCP.
async function issueProjects(
  userId: string,
  projectIds: number[],
  headers: Headers,
  action: 'read' | 'edit' = 'read',
): Promise<Set<number>> {
  const bound = boundProjectIds(headers);
  const ids = [...new Set(projectIds)].filter((id) => bound === null || bound.includes(id));
  if (ids.length === 0) return new Set();
  const accesses = await projectAccesses(userId, {
    projectIds: ids,
    mcpOnly: isMcpRequest(headers),
  });
  return new Set(
    [...accesses]
      .filter(([, access]) => hasPermission(access.permissions, 'work_items', action))
      .map(([id]) => id),
  );
}

// Linking a page to a work item, or unlinking it, changes the work item too.
async function assertEditsIssues(
  userId: string,
  projectId: number,
  headers: Headers,
): Promise<void> {
  if (!(await issueProjects(userId, [projectId], headers, 'edit')).has(projectId)) {
    throw new HttpError(403, 'You do not have permission to edit work items in that project');
  }
}

const issueColumns = {
  issueId: issue.id,
  projectId: issue.projectId,
  projectKey: project.key,
  sequenceNumber: issue.sequenceNumber,
  title: issue.title,
  archivedAt: issue.archivedAt,
};

export async function listDocumentIssueLinks(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  headers: Headers,
): Promise<DocumentIssueLinkRow[] | null> {
  if (!(await visibleDocument(space, documentId, userId))) return null;
  const rows = await db
    .select({ ...issueColumns, createdAt: projectDocumentIssue.createdAt })
    .from(projectDocumentIssue)
    .innerJoin(issue, eq(issue.id, projectDocumentIssue.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(projectDocumentIssue.documentId, documentId), issueOfSpace(space)))
    .orderBy(asc(project.key), asc(issue.sequenceNumber));
  const readable = await issueProjects(
    userId,
    rows.map((row) => row.projectId),
    headers,
  );
  const shown = rows.filter((row) => readable.has(row.projectId));
  const sources = await issueSources(shown.map((row) => row.issueId));
  return shown.map((row) => ({
    issueId: row.issueId,
    projectId: row.projectId,
    sequenceNumber: row.sequenceNumber,
    identifier: `${row.projectKey}-${row.sequenceNumber}`,
    title: row.title,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt.toISOString(),
    source: sources.get(row.issueId) ?? null,
  }));
}

// The Docs whose pages a work item or an initiative of the project shows and links: the project's,
// and its team's own and its workspace's where the user reads them. Null when there is no project.
export async function projectLinkSpaces(
  projectId: number,
  userId: string,
): Promise<DocumentSpace[] | null> {
  const [owner] = await db
    .select({ teamId: project.teamId, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  if (!owner) return null;
  const others = [teamSpace(owner.teamId, owner.workspaceId), workspaceSpace(owner.workspaceId)];
  const read = await Promise.all(others.map((space) => getSpaceAccess(space, userId)));
  return [{ ...owner, projectId }, ...others.filter((_, i) => read[i] !== null)];
}

// The pages linked to an issue, in the Docs projectLinkSpaces gives.
export async function listIssueDocumentLinks(
  projectId: number,
  issueId: number,
  userId: string,
): Promise<IssueDocumentLinkRow[] | null> {
  const [workItem] = await db
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.id, issueId), eq(issue.projectId, projectId)))
    .limit(1);
  const spaces = workItem ? await projectLinkSpaces(projectId, userId) : null;
  if (!spaces) return null;

  const rows = await db
    .select({ ...documentLinkColumns, createdAt: projectDocumentIssue.createdAt })
    .from(projectDocumentIssue)
    .innerJoin(projectDocument, eq(projectDocument.id, projectDocumentIssue.documentId))
    .where(
      and(eq(projectDocumentIssue.issueId, issueId), inSpaces(spaces), documentVisibleTo(userId)),
    )
    .orderBy(asc(projectDocument.title), asc(projectDocument.id));
  return rows.map(documentLinkRow);
}

export async function addDocumentIssueLink(input: {
  space: DocumentSpace;
  documentId: number;
  issueId: number;
  userId: string;
  headers: Headers;
}): Promise<DocumentIssueLinkRow> {
  const link = await db.transaction(async (tx) => {
    const document = await visibleDocument(input.space, input.documentId, input.userId, tx);
    if (!document) throw new HttpError(404, 'Document not found');
    if (document.archivedAt !== null)
      throw new HttpError(409, 'Archived documents cannot be linked');

    const [workItem] = await tx
      .select(issueColumns)
      .from(issue)
      .innerJoin(project, eq(project.id, issue.projectId))
      .innerJoin(team, eq(team.id, project.teamId))
      .where(and(eq(issue.id, input.issueId), issueOfSpace(input.space)))
      .limit(1);
    if (
      !workItem ||
      !(await issueProjects(input.userId, [workItem.projectId], input.headers)).has(
        workItem.projectId,
      )
    ) {
      throw new HttpError(404, 'Issue not found');
    }
    await assertEditsIssues(input.userId, workItem.projectId, input.headers);

    const [created] = await tx
      .insert(projectDocumentIssue)
      .values({
        documentId: input.documentId,
        issueId: input.issueId,
        createdByUserId: input.userId,
      })
      .onConflictDoNothing()
      .returning({ createdAt: projectDocumentIssue.createdAt });
    if (!created) throw new HttpError(409, 'The document is already linked to this issue');

    return {
      issueId: workItem.issueId,
      projectId: workItem.projectId,
      sequenceNumber: workItem.sequenceNumber,
      identifier: `${workItem.projectKey}-${workItem.sequenceNumber}`,
      title: workItem.title,
      archived: workItem.archivedAt !== null,
      createdAt: created.createdAt.toISOString(),
    };
  });
  return { ...link, source: (await issueSources([link.issueId])).get(link.issueId) ?? null };
}

export async function removeDocumentIssueLink(input: {
  space: DocumentSpace;
  documentId: number;
  issueId: number;
  userId: string;
  headers: Headers;
}): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await visibleDocument(input.space, input.documentId, input.userId, tx))) {
      throw new HttpError(404, 'Document not found');
    }
    const [linked] = await tx
      .select({ projectId: issue.projectId })
      .from(issue)
      .where(eq(issue.id, input.issueId));
    if (linked) await assertEditsIssues(input.userId, linked.projectId, input.headers);
    const removed = await tx
      .delete(projectDocumentIssue)
      .where(
        and(
          eq(projectDocumentIssue.documentId, input.documentId),
          eq(projectDocumentIssue.issueId, input.issueId),
        ),
      )
      .returning({ issueId: projectDocumentIssue.issueId });
    return removed.length > 0;
  });
}

// A page links to the initiatives its space reaches for the person: from a project as
// reachableFromProject says, from a team or the workspace those the person sees in the workspace.
async function reachableFromSpace(
  space: DocumentSpace,
  userId: string,
  headers?: Headers,
): Promise<SQL> {
  if (space.projectId !== null) return reachableFromProject(space.projectId, userId, headers);
  const reach = await initiativeReach(space.workspaceId, userId, 'read', headers);
  return visibleInitiatives(space.workspaceId, reach);
}

async function linkableInitiative(
  space: DocumentSpace,
  initiativeId: number,
  userId: string,
  headers?: Headers,
): Promise<SQL> {
  return and(eq(initiative.id, initiativeId), await reachableFromSpace(space, userId, headers))!;
}

export async function listDocumentInitiativeLinks(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  headers?: Headers,
): Promise<DocumentInitiativeLinkRow[] | null> {
  if (!(await visibleDocument(space, documentId, userId))) return null;
  const rows = await db
    .select({
      initiativeId: initiative.id,
      title: initiative.title,
      createdAt: projectDocumentInitiative.createdAt,
    })
    .from(projectDocumentInitiative)
    .innerJoin(initiative, eq(initiative.id, projectDocumentInitiative.initiativeId))
    .where(
      and(
        eq(projectDocumentInitiative.documentId, documentId),
        await reachableFromSpace(space, userId, headers),
      ),
    )
    .orderBy(asc(initiative.title), asc(initiative.id));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

// The pages linked to an initiative the project reaches, in the Docs projectLinkSpaces gives.
export async function listInitiativeDocumentLinks(
  projectId: number,
  initiativeId: number,
  userId: string,
  headers?: Headers,
): Promise<IssueDocumentLinkRow[] | null> {
  const spaces = await projectLinkSpaces(projectId, userId);
  if (!spaces) return null;
  const [target] = await db
    .select({ id: initiative.id })
    .from(initiative)
    .where(await linkableInitiative(spaces[0]!, initiativeId, userId, headers))
    .limit(1);
  if (!target) return null;

  const rows = await db
    .select({ ...documentLinkColumns, createdAt: projectDocumentInitiative.createdAt })
    .from(projectDocumentInitiative)
    .innerJoin(projectDocument, eq(projectDocument.id, projectDocumentInitiative.documentId))
    .where(
      and(
        eq(projectDocumentInitiative.initiativeId, initiativeId),
        inSpaces(spaces),
        documentVisibleTo(userId),
      ),
    )
    .orderBy(asc(projectDocument.title), asc(projectDocument.id));
  return rows.map(documentLinkRow);
}

export interface InitiativeDocumentLinkRow extends IssueDocumentLinkRow {
  projectRef: string | null;
}

// The Docs pages linked to an initiative in the spaces the user reads, each with its project. A
// project's page counts while the project has Docs and initiatives on.
export async function listInitiativeDocumentLinksAcross(
  initiativeId: number,
  spaces: DocumentSpace[],
  userId: string,
): Promise<InitiativeDocumentLinkRow[]> {
  if (spaces.length === 0) return [];
  const rows = await db
    .select({
      ...documentLinkColumns,
      createdAt: projectDocumentInitiative.createdAt,
      projectRef: sql<
        string | null
      >`case when ${project.id} is null then null else ${projectRefSql} end`,
    })
    .from(projectDocumentInitiative)
    .innerJoin(projectDocument, eq(projectDocument.id, projectDocumentInitiative.documentId))
    .leftJoin(project, eq(project.id, projectDocument.projectId))
    .leftJoin(team, eq(team.id, project.teamId))
    .where(
      and(
        eq(projectDocumentInitiative.initiativeId, initiativeId),
        inSpaces(spaces),
        or(
          isNull(projectDocument.projectId),
          and(eq(project.documentsEnabled, true), eq(project.initiativesEnabled, true)),
        ),
        documentVisibleTo(userId),
      ),
    )
    .orderBy(asc(projectDocument.title), asc(projectDocument.id));
  return rows.map(({ projectRef, ...row }) => ({ ...documentLinkRow(row), projectRef }));
}

export async function addDocumentInitiativeLink(input: {
  space: DocumentSpace;
  documentId: number;
  initiativeId: number;
  userId: string;
  headers?: Headers;
}): Promise<IssueDocumentLinkRow> {
  return db.transaction(async (tx) => {
    const document = await visibleDocument(input.space, input.documentId, input.userId, tx);
    if (!document) throw new HttpError(404, 'Document not found');
    if (document.archivedAt !== null)
      throw new HttpError(409, 'Archived documents cannot be linked');

    const [target] = await tx
      .select({ id: initiative.id })
      .from(initiative)
      .where(await linkableInitiative(input.space, input.initiativeId, input.userId, input.headers))
      .limit(1);
    if (!target) throw new HttpError(404, 'Initiative not found');

    const [created] = await tx
      .insert(projectDocumentInitiative)
      .values({
        documentId: input.documentId,
        initiativeId: input.initiativeId,
        createdByUserId: input.userId,
      })
      .onConflictDoNothing()
      .returning({ createdAt: projectDocumentInitiative.createdAt });
    if (!created) throw new HttpError(409, 'The document is already linked to this initiative');

    return documentLinkRow({
      ...document,
      ...input.space,
      documentId: document.id,
      createdAt: created.createdAt,
    });
  });
}

export async function removeDocumentInitiativeLink(input: {
  space: DocumentSpace;
  documentId: number;
  initiativeId: number;
  userId: string;
}): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await visibleDocument(input.space, input.documentId, input.userId, tx))) {
      throw new HttpError(404, 'Document not found');
    }
    const removed = await tx
      .delete(projectDocumentInitiative)
      .where(
        and(
          eq(projectDocumentInitiative.documentId, input.documentId),
          eq(projectDocumentInitiative.initiativeId, input.initiativeId),
        ),
      )
      .returning({ initiativeId: projectDocumentInitiative.initiativeId });
    return removed.length > 0;
  });
}
