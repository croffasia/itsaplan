import {
  agentApproval,
  aiAgent,
  db,
  documentComment,
  issue,
  issueActivity,
  project,
  projectColumn,
  projectMember,
  team,
  teamMember,
  user,
} from '@repo/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { projectRefSql } from '#modules/teams/ref';
import { HttpError, iso } from '#shared/lib';
import {
  activeUser,
  approvalVisibleTo,
  deciderReach,
  decidesOn,
  mayBeAssigned,
  readsInternalOf,
  readsItemsOf,
  type DeciderReach,
} from './access';
import { approvalExtension } from './extension';
import type { ApprovalSubject, SubjectContent } from './subjects';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'canceled';

export interface ApprovalFilter {
  // 'decided' is every request that waits no longer, a canceled one included.
  state?: 'open' | 'decided';
  // The requests that wait for the caller.
  mine?: boolean;
  workspaceId?: number;
  projectIds?: number[];
  // The requests of these teams about no project, besides those of projectIds.
  teamIds?: number[];
  // The requests about one of these, and those its comments tell of.
  issueId?: number;
  documentId?: number;
  initiativeId?: number;
  // The projects whose issues' comments the initiative's discussion shows the caller.
  initiativeProjectIds?: number[];
  noteBoardId?: number;
  runId?: number;
  agentId?: number;
  // A channel of an extension, or null for the Agents channel.
  channelId?: number | null;
}

const assignee = alias(user, 'approval_assignee');
const requester = alias(user, 'approval_requester');
const decider = alias(user, 'approval_decider');

// How much of a text a request shows: its start in a list, and all of the longest page where it is
// read alone. An attachment's content is sent as one text, which can be longer still.
const IN_LIST = 20_000;
const ALONE = 250_000;

// The arguments for a list, whose long texts stay in the database but for one character more than
// it shows, which tells `shortened` that they were longer.
const listedArgs = sql<Record<string, unknown>>`(
  SELECT coalesce(jsonb_object_agg(key, CASE WHEN jsonb_typeof(value) = 'string'
    THEN to_jsonb(left(value #>> '{}', ${IN_LIST + 1})) ELSE value END), '{}')
  FROM jsonb_each(${agentApproval.args}))`.mapWith(agentApproval.args);

function selectApprovals(isList = false) {
  return (
    db
      .select({
        row: { ...getTableColumns(agentApproval), ...(isList && { args: listedArgs }) },
        agent: { id: aiAgent.id, username: aiAgent.username, name: user.name, image: user.image },
        project: { id: project.id, name: project.name, ref: projectRefSql },
        projectKey: project.key,
        issue: { id: issue.id, number: issue.sequenceNumber, title: issue.title },
        issueState: {
          name: projectColumn.name,
          type: projectColumn.stateType,
          color: projectColumn.color,
        },
        assignee: { id: assignee.id, name: assignee.name, image: assignee.image },
        // Whether the comment the request is told of in is internal.
        isToldInternally: sql<boolean>`EXISTS (SELECT 1 FROM ${issueActivity}
          WHERE ${issueActivity.id}::text = ${agentApproval.commentId} AND ${issueActivity.internal})`,
        requestedBy: { id: requester.id, name: requester.name, image: requester.image },
        decidedBy: { id: decider.id, name: decider.name, image: decider.image },
      })
      .from(agentApproval)
      .innerJoin(aiAgent, eq(aiAgent.id, agentApproval.agentId))
      .innerJoin(user, eq(user.id, aiAgent.userId))
      .innerJoin(team, eq(team.id, agentApproval.teamId))
      .leftJoin(project, eq(project.id, agentApproval.projectId))
      // An issue moved to another project is not named to the people of this one.
      .leftJoin(
        issue,
        and(
          eq(issue.id, agentApproval.issueId),
          eq(issue.projectId, agentApproval.projectId),
          isNull(issue.deletedAt),
        ),
      )
      .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .leftJoin(assignee, eq(assignee.id, agentApproval.assigneeUserId))
      .leftJoin(requester, eq(requester.id, agentApproval.requestedByUserId))
      .leftJoin(decider, eq(decider.id, agentApproval.decidedByUserId))
  );
}

type Selected = Awaited<ReturnType<typeof selectApprovals>>[number];

// The arguments with their long texts cut, and whether any was.
function shortened(args: Record<string, unknown>, limit: number) {
  let isCut = false;
  const short = (value: unknown): unknown => {
    if (typeof value === 'string' && value.length > limit) {
      isCut = true;
      return `${value.slice(0, limit)}…`;
    }
    if (Array.isArray(value)) return value.map(short);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, short(inner)]));
  };
  return { args: short(args) as Record<string, unknown>, isCut };
}

const readsInternal = (reach: DeciderReach | null, row: Selected['row']) =>
  reach === null || readsInternalOf(reach, row);

const isClosedTo = (reach: DeciderReach | null, row: Selected['row']) =>
  row.internal && !readsInternal(reach, row);

// A person reads of an approved action only why it failed: its answer can hold a secret of the
// agent, such as a new key. Of an internal request not even that.
const resultForPeople = (
  { result, failed }: { result: string | null; failed: boolean },
  isClosed = false,
) => (result === null || (failed && !isClosed) ? result : '');

// The notes a call sends are counted on its card. A canvas can be private from those who read the
// request. Of an internal request they may only be told that it is one.
function argsForPeople({ row }: Selected, reach: DeciderReach) {
  const { args, subject } = row;
  if (isClosedTo(reach, row)) return { internal: true };
  if (!(subject as ApprovalSubject | null)?.covers.includes('canvas')) return args;
  return Object.fromEntries(Object.entries(args).filter(([key]) => key !== 'canvas'));
}

// How many work items an object holds, and how far they are, is told to those who read them. The
// internal comments and files are counted for their readers alone.
function subjectForPeople({ row }: Selected, reach: DeciderReach | null): ApprovalSubject | null {
  const subject = row.subject as ApprovalSubject | null;
  if (!subject || isClosedTo(reach, row)) return null;
  const countsInternal = readsInternal(reach, row);
  const readsItems = reach === null || readsItemsOf(reach, row);
  const told = (contents?: SubjectContent[]) =>
    contents
      ?.filter(({ of }) => readsItems || of !== 'items')
      .map(({ internal = 0, ...one }) => ({
        ...one,
        count: countsInternal ? one.count : one.count - internal,
      }))
      .filter(({ count }) => count > 0);
  return {
    ...subject,
    contents: told(subject.contents),
    cards: subject.cards.map(({ progress, ...card }) => ({
      ...card,
      ...(readsItems && { progress }),
      contents: told(card.contents),
    })),
  };
}

function toDto(
  selected: Selected,
  channels: Map<number, string>,
  reach: DeciderReach | null,
  textLimit = IN_LIST,
) {
  const { row, projectKey } = selected;
  const isClosed = isClosedTo(reach, row);
  return {
    id: row.id,
    status: row.status as ApprovalStatus,
    title: row.title,
    action: row.action,
    ...shortened(reach === null ? row.args : argsForPeople(selected, reach), textLimit),
    refs: isClosed ? {} : row.refs,
    subject: subjectForPeople(selected, reach),
    commentId: selected.isToldInternally && !readsInternal(reach, row) ? null : row.commentId,
    agent: selected.agent,
    teamId: row.teamId,
    project: selected.project,
    issue: selected.issue && {
      id: selected.issue.id,
      identifier: `${projectKey}-${selected.issue.number}`,
      title: selected.issue.title,
      state: selected.issueState,
    },
    runId: isClosed ? null : row.runId,
    // null is the Agents channel. A channel deleted since has no name.
    channel:
      row.channelId == null
        ? null
        : { id: row.channelId, name: channels.get(row.channelId) ?? null },
    requestedBy: selected.requestedBy,
    assignee: selected.assignee,
    decidedBy: selected.decidedBy,
    decidedAt: row.decidedAt ? iso(row.decidedAt) : null,
    comment: isClosed && row.decidedByUserId !== reach?.userId ? null : row.comment,
    result: reach === null ? row.result : resultForPeople(row, isClosed),
    failed: row.failed,
    canDecide: row.status === 'pending' && reach !== null && decidesOn(reach, row),
    canOpen: true,
    createdAt: iso(row.createdAt),
  };
}

export type ApprovalDto = ReturnType<typeof toDto>;

async function channelNames(rows: Selected[]): Promise<Map<number, string>> {
  const ids = [...new Set(rows.flatMap(({ row }) => row.channelId ?? []))];
  if (ids.length === 0) return new Map();
  return (await approvalExtension().channelNames?.(ids)) ?? new Map();
}

const isAbout = (kind: string, id: number) =>
  sql`${agentApproval.subject} @> ${JSON.stringify({ kind, cards: [{ id }] })}::jsonb`;

const toldIn = (owner: SQL) =>
  inArray(
    agentApproval.commentId,
    db
      .select({ id: sql<string>`${issueActivity.id}::text` })
      .from(issueActivity)
      .where(and(owner, isNull(issueActivity.deletedAt))),
  );

// The requests the comments of a page tell of.
function toldOnPage(filter: ApprovalFilter): SQL | undefined {
  const { issueId, documentId, initiativeId, initiativeProjectIds = [] } = filter;
  if (issueId != null) return toldIn(eq(issueActivity.issueId, issueId));
  if (initiativeId != null) {
    const own = toldIn(eq(issueActivity.initiativeId, initiativeId));
    if (initiativeProjectIds.length === 0) return own;
    const issues = db
      .select({ id: issue.id })
      .from(issue)
      .where(
        and(
          eq(issue.initiativeId, initiativeId),
          inArray(issue.projectId, initiativeProjectIds),
          isNull(issue.deletedAt),
        ),
      );
    return or(own, toldIn(inArray(issueActivity.issueId, issues)));
  }
  if (documentId == null) return undefined;
  return inArray(
    agentApproval.commentId,
    db
      .select({ id: sql<string>`${documentComment.id}::text` })
      .from(documentComment)
      .where(eq(documentComment.documentId, documentId)),
  );
}

// The requests an internal comment tells of, outside the projects whose internal comments the
// reader sees.
const toldInternally = (internalProjects: number[]) =>
  toldIn(
    and(
      eq(issueActivity.internal, true),
      notInArray(
        issueActivity.issueId,
        db.select({ id: issue.id }).from(issue).where(inArray(issue.projectId, internalProjects)),
      ),
    )!,
  );

// The requests one page shows: about its object, or told of in its comments. The discussion of an
// initiative also holds the comments of its issues.
function onPage(filter: ApprovalFilter): SQL | undefined {
  const { issueId, documentId, initiativeId, noteBoardId } = filter;
  const told = toldOnPage(filter);
  if (issueId != null) return or(eq(agentApproval.issueId, issueId), told);
  if (documentId != null) return or(isAbout('document', documentId), told);
  if (noteBoardId != null) return isAbout('noteBoard', noteBoardId);
  if (initiativeId == null) return undefined;
  const issues = db
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.initiativeId, initiativeId), isNull(issue.deletedAt)));
  return or(
    isAbout('initiative', initiativeId),
    told,
    toldIn(inArray(issueActivity.issueId, issues)),
  );
}

// A request as someone reads it who only reads the page it is told of on: where it stands and who
// decides. What the agent sent may tell of things they cannot open.
function outline(dto: ApprovalDto, filter: ApprovalFilter): ApprovalDto {
  const { issueId, documentId, initiativeId } = filter;
  const { subject } = dto;
  const [card] = subject?.cards ?? [];
  const isPage =
    subject?.total === 1 &&
    ((subject.kind === 'issue' && card.id === issueId) ||
      (subject.kind === 'document' && card.id === documentId) ||
      (subject.kind === 'initiative' && card.id === initiativeId));
  return {
    ...dto,
    args: {},
    isCut: false,
    refs: {},
    subject: isPage ? { ...subject, before: {}, beforeRefs: {} } : null,
    project: null,
    issue: null,
    runId: null,
    channel: null,
    comment: null,
    result: null,
    canDecide: false,
    canOpen: false,
  };
}

function matches(filter: ApprovalFilter, userId: string): SQL | undefined {
  const { state, mine, workspaceId, projectIds, teamIds, runId, agentId, channelId } = filter;
  return and(
    state === 'open' ? eq(agentApproval.status, 'pending') : undefined,
    state === 'decided' ? ne(agentApproval.status, 'pending') : undefined,
    mine ? eq(agentApproval.assigneeUserId, userId) : undefined,
    workspaceId == null
      ? undefined
      : inArray(
          agentApproval.teamId,
          db.select({ id: team.id }).from(team).where(eq(team.workspaceId, workspaceId)),
        ),
    (projectIds || teamIds) &&
      or(
        inArray(agentApproval.projectId, projectIds ?? []),
        and(isNull(agentApproval.projectId), inArray(agentApproval.teamId, teamIds ?? [])),
      ),
    onPage(filter),
    runId == null ? undefined : eq(agentApproval.runId, runId),
    agentId == null ? undefined : eq(agentApproval.agentId, agentId),
    channelId === null ? isNull(agentApproval.channelId) : undefined,
    channelId == null ? undefined : eq(agentApproval.channelId, channelId),
  );
}

// Newest first, a page before `cursor`. The caller has checked that the person reads the issue,
// the page or the initiative of the filter: they are shown every request the comments they
// read there tell of.
export async function listApprovals(
  userId: string,
  filter: ApprovalFilter,
  { limit, cursor }: { limit: number; cursor?: number },
): Promise<{ items: ApprovalDto[]; nextCursor: number | null }> {
  const reach = await deciderReach(userId);
  const visible = await approvalVisibleTo(reach);
  const told = toldOnPage(filter);
  const toldToReader = told && and(told, not(toldInternally([...reach.internalCommentProjectIds])));
  const rows = await selectApprovals(true)
    .where(
      and(
        or(visible, toldToReader),
        matches(filter, userId),
        cursor == null ? undefined : lt(agentApproval.id, cursor),
      ),
    )
    .orderBy(desc(agentApproval.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const ids = page.map(({ row }) => row.id);
  const [channels, whole] = await Promise.all([
    channelNames(page),
    db
      .select({ id: agentApproval.id })
      .from(agentApproval)
      .where(and(inArray(agentApproval.id, ids), visible)),
  ]);
  const readWhole = new Set(whole.map(({ id }) => id));
  return {
    items: page.map((row) => {
      const dto = toDto(row, channels, reach);
      return readWhole.has(dto.id) ? dto : outline(dto, filter);
    }),
    nextCursor: rows.length > limit ? page[page.length - 1].row.id : null,
  };
}

// How many requests wait, for the caller and for anyone, and how many there are at all, among
// those the caller reads.
export async function countApprovals(
  userId: string,
  filter: Pick<ApprovalFilter, 'workspaceId' | 'projectIds' | 'teamIds' | 'channelId'>,
): Promise<{ mine: number; all: number; total: number }> {
  const open = eq(agentApproval.status, 'pending');
  const [row] = await db
    .select({
      mine: count(sql`CASE WHEN ${and(open, eq(agentApproval.assigneeUserId, userId))} THEN 1 END`),
      all: count(sql`CASE WHEN ${open} THEN 1 END`),
      total: count(),
    })
    .from(agentApproval)
    .where(and(await approvalVisibleTo(await deciderReach(userId)), matches(filter, userId)));
  return row;
}

// The request as its agent or a person reads it, or null for anyone else.
export async function findApproval(id: number, userId: string): Promise<ApprovalDto | null> {
  const reach = await deciderReach(userId);
  const byAgent = await selectApprovals()
    .where(and(eq(agentApproval.id, id), eq(aiAgent.userId, userId)))
    .limit(1);
  const [row] =
    byAgent.length > 0
      ? byAgent
      : await selectApprovals()
          .where(and(eq(agentApproval.id, id), await approvalVisibleTo(reach)))
          .limit(1);
  if (!row) return null;
  // An agent reads its own request in full, but an internal one only in work for someone who reads
  // internal comments.
  const inFull = byAgent.length > 0 && !isClosedTo(reach, row.row);
  return toDto(row, await channelNames([row]), inFull ? null : reach, ALONE);
}

export async function getApproval(id: number, userId: string): Promise<ApprovalDto> {
  const request = await findApproval(id, userId);
  if (!request) throw new HttpError(404, 'Request not found');
  return request;
}

// A request that its own action deleted, as the person who decided on it read it before.
export function decidedDto(
  asked: ApprovalDto,
  decided: Pick<Selected['row'], 'status' | 'failed' | 'result' | 'comment' | 'decidedAt'>,
): ApprovalDto {
  return {
    ...asked,
    status: decided.status as ApprovalStatus,
    decidedAt: decided.decidedAt && iso(decided.decidedAt),
    comment: decided.comment,
    result: resultForPeople(decided),
    failed: decided.failed,
    canDecide: false,
  };
}

// The request, once the person may decide on it and it still waits.
export async function assertDecides(id: number, userId: string): Promise<ApprovalDto> {
  const request = await getApproval(id, userId);
  if (request.status !== 'pending') throw new HttpError(409, 'This request is already decided');
  if (!request.canDecide) throw new HttpError(403, 'This request waits for someone else');
  return request;
}

// The people a request can be given to: the members of its project, or of its team.
export async function listAssignees(
  request: { teamId: number; project: { id: number } | null },
  onWorkItems = false,
) {
  const members = request.project
    ? db
        .select({ id: projectMember.userId })
        .from(projectMember)
        .where(eq(projectMember.projectId, request.project.id))
    : db
        .select({ id: teamMember.userId })
        .from(teamMember)
        .where(eq(teamMember.teamId, request.teamId));
  const people = await db
    .select({ id: user.id, name: user.name, image: user.image })
    .from(user)
    .where(
      and(
        activeUser,
        inArray(user.id, members),
        notInArray(user.id, db.select({ id: aiAgent.userId }).from(aiAgent)),
      ),
    )
    .orderBy(asc(user.name), asc(user.id));
  if (!onWorkItems) return people;
  const projectId = request.project?.id ?? null;
  const allowed = await Promise.all(
    people.map(({ id }) => mayBeAssigned(id, request.teamId, projectId, true)),
  );
  return people.filter((_, index) => allowed[index]);
}
