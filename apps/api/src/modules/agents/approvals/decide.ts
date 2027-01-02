import { agentApproval, aiAgent, db, user } from '@repo/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { getMcpApp } from '#mcp/app-ref';
import { dispatchTool } from '#mcp/dispatch';
import { routeTools } from '#mcp/generate';
import { HttpError } from '#shared/lib';
import { toolText } from '../chat-parts';
import { errorMessage } from '../core/helpers/errors';
import { actFor } from '../core/run-initiator';
import { grantedActions, toolMeta } from '../core/runtime/tools/catalog';
import { isMcpToolKey } from '../integrations/mcp-tools';
import { agentToolSet } from '../tools/service';
import { isOnWorkItems, mayBeAssigned, outsideLocked, pickAssignee } from './access';
import { continueRun } from './continue';
import { approvalExtension } from './extension';
import { tellOf, type ApprovalNotice } from './notices';
import { subjectOf, type ApprovalSubject } from './subjects';

type ApprovalRow = typeof agentApproval.$inferSelect;

const isPending = (id: number) =>
  and(eq(agentApproval.id, id), eq(agentApproval.status, 'pending'));

const routeOf = (action: string) => routeTools(getMcpApp()).find((tool) => tool.name === action);

const alreadyDecided = () => new HttpError(409, 'This request is already decided');

// What a decision came to. An action can take its own request along, such as one that deletes the
// project, so the caller cannot always read it afterwards.
type Decided = Pick<ApprovalRow, 'status' | 'failed' | 'result' | 'comment' | 'decidedAt'>;

export async function approve(
  id: number,
  userId: string,
  comment: string | null,
): Promise<Decided> {
  await assertAsShown(id);
  const row = await close(id, 'approved', userId, comment);
  const { text, failed } = await carryOut(row);
  await db.update(agentApproval).set({ result: text, failed }).where(eq(agentApproval.id, id));
  await goOn(row, userId);
  return { ...row, result: text, failed };
}

export async function reject(id: number, userId: string, comment: string | null): Promise<Decided> {
  const row = await close(id, 'rejected', userId, comment);
  await goOn(row, userId);
  return row;
}

// The agent can change the object after it asked, such as put more under what is to be deleted. A
// person approves what they were shown, so what differs is shown to them first.
async function assertAsShown(id: number): Promise<void> {
  const [row] = await db
    .select({ request: agentApproval, agentUserId: aiAgent.userId })
    .from(agentApproval)
    .innerJoin(aiAgent, eq(aiAgent.id, agentApproval.agentId))
    .where(eq(agentApproval.id, id));
  const route = row && routeOf(row.request.action);
  if (!route) return;
  const { teamId, projectId, boundProjectIds, args, subject } = row.request;
  const caller = { userId: row.agentUserId, teamId, boundProjectIds };
  const now = await subjectOf(route, args, caller, projectId).catch((error) => {
    // The call itself is then refused, and the agent told why.
    if (error instanceof HttpError) return null;
    throw error;
  });
  if (!now || isDeepStrictEqual(shownOf(now), shownOf(subject as ApprovalSubject | null))) return;
  await db.update(agentApproval).set({ subject: now }).where(isPending(id));
  throw new HttpError(
    409,
    'This changed after the agent asked. Check it again before you approve.',
  );
}

// What a decision rests on. Comments come and go while a request waits, the agent's own among them.
function shownOf(subject: ApprovalSubject | null) {
  if (!subject) return null;
  const { effect, cards, others, before } = subject;
  const isLost = effect === 'delete' || effect === 'archive';
  const contents = subject.contents ?? cards.flatMap((card) => card.contents ?? []);
  // As jsonb keeps it.
  return JSON.parse(
    JSON.stringify({
      cards: cards.map(({ id, name, text, noteChanges }) => ({ id, name, text, noteChanges })),
      contents: isLost ? contents.filter((one) => one.of !== 'comments') : [],
      others,
      before,
    }),
  ) as unknown;
}

// Marks the request decided before anything runs, so of two people who decide at once one gets
// a 409 and the action runs once.
async function close(
  id: number,
  status: 'approved' | 'rejected',
  userId: string,
  comment: string | null,
): Promise<ApprovalRow> {
  const [row] = await db
    .update(agentApproval)
    .set({ status, decidedByUserId: userId, decidedAt: new Date(), comment })
    .where(isPending(id))
    .returning();
  if (!row) throw alreadyDecided();
  return row;
}

async function goOn(row: ApprovalRow, userId: string): Promise<void> {
  if (row.runId != null) await continueRun(row.runId);
  const isApproved = row.status === 'approved';
  const template = isApproved ? 'approvalApproved' : 'approvalRejected';
  await tellOf(row.id, row.assigneeUserId, 'request_decided', { template }, userId);
  await approvalExtension().changed?.({
    type: isApproved ? 'approved' : 'rejected',
    approvalIds: [row.id],
    actorUserId: userId,
  });
}

// Runs the stored call as the agent, with the rights and the actions the agent has now.
async function carryOut(row: ApprovalRow): Promise<{ text: string; failed: boolean }> {
  const [agent] = await db
    .select({
      id: aiAgent.id,
      teamId: aiAgent.teamId,
      userId: aiAgent.userId,
      kind: aiAgent.kind,
      tools: aiAgent.tools,
    })
    .from(aiAgent)
    .where(eq(aiAgent.id, row.agentId));
  const work = { initiator: row.requestedByUserId, runId: row.runId, threadId: row.threadId };
  try {
    const { value, failed } = await actFor(work, () => call(agent, row));
    // Postgres stores no NUL character in a text.
    return { text: (toolText(value) ?? 'Done').replaceAll('\0', ''), failed };
  } catch (error) {
    return { text: errorMessage(error, 'Tool call failed'), failed: true };
  }
}

async function call(
  agent: Pick<typeof aiAgent.$inferSelect, 'id' | 'teamId' | 'userId' | 'kind' | 'tools'>,
  row: ApprovalRow,
): Promise<{ value: unknown; failed: boolean }> {
  const route = routeOf(row.action);
  if (route) {
    // An external agent stores no actions, and one outside the catalog is given for a single run.
    const isListed = agent.kind === 'internal' && toolMeta(row.action) !== undefined;
    if (isListed && !grantedActions(agent.tools).has(row.action)) {
      throw new HttpError(404, 'The agent no longer has this action');
    }
    const { text, isError } = await dispatchTool(
      getMcpApp(),
      route,
      row.args,
      { kind: 'agent', userId: agent.userId },
      { viaMcpEndpoint: false, projectIds: row.boundProjectIds ?? undefined },
    );
    return { value: text || undefined, failed: isError };
  }
  const tools = await agentToolSet(agent, { runId: row.runId ?? undefined });
  const tool = tools.find(({ id }) => id === row.agentToolId);
  if (!tool) {
    throw new HttpError(
      404,
      isMcpToolKey(row.action)
        ? 'The tool was removed or changed, or its server did not answer'
        : 'The agent no longer has this tool',
    );
  }
  if ((tool.definitionHash ?? null) !== row.toolDefinitionHash) {
    throw new HttpError(409, 'The tool or its server address changed after the agent asked');
  }
  return { value: await tool.runApproved(row.args), failed: false };
}

// Gives a request to another person, who then decides on it. `channelId` moves it to a channel
// of an extension as well, and `notice` is what they are told when no person passed it on. With
// `from` it is given only while it still waits for that person.
export async function assign(
  id: number,
  assigneeUserId: string,
  actorUserId: string | null,
  {
    channelId,
    notice,
    from,
  }: { channelId?: number; notice?: ApprovalNotice; from?: string | null } = {},
): Promise<void> {
  const [row] = await db
    .select({
      teamId: agentApproval.teamId,
      projectId: agentApproval.projectId,
      action: agentApproval.action,
      issueId: agentApproval.issueId,
      assigneeUserId: agentApproval.assigneeUserId,
      agentUserId: aiAgent.userId,
    })
    .from(agentApproval)
    .innerJoin(aiAgent, eq(aiAgent.id, agentApproval.agentId))
    .where(eq(agentApproval.id, id));
  if (!row) throw new HttpError(404, 'Request not found');
  if (!(await mayBeAssigned(assigneeUserId, row.teamId, row.projectId, isOnWorkItems(row)))) {
    throw new HttpError(400, 'This person has no access to what the request is about');
  }
  const moved = await db
    .update(agentApproval)
    .set({ assigneeUserId, channelId })
    .where(
      and(
        isPending(id),
        from === undefined
          ? undefined
          : sql`${agentApproval.assigneeUserId} IS NOT DISTINCT FROM ${from}`,
      ),
    )
    .returning({ id: agentApproval.id });
  if (moved.length === 0) throw alreadyDecided();
  if (assigneeUserId !== row.assigneeUserId) {
    // To the next person a request that its agent or a deadline moved is a new one.
    const isPassedOn = actorUserId !== null && actorUserId !== row.agentUserId;
    if (isPassedOn) {
      const passedOn = { template: 'approvalAssigned' };
      await tellOf(id, assigneeUserId, 'request_assigned', passedOn, actorUserId);
    } else {
      const received = notice ?? { template: 'approvalReceived' };
      await tellOf(id, assigneeUserId, 'request_received', received, row.agentUserId);
    }
    await tellPassedOn(id, row.assigneeUserId, assigneeUserId, actorUserId);
  }
  await approvalExtension().changed?.({ type: 'assigned', approvalIds: [id], actorUserId });
}

// Tells the one a request waited for that another person decides on it now.
async function tellPassedOn(
  id: number,
  userId: string | null,
  nextUserId: string,
  actorUserId: string | null,
): Promise<void> {
  const [next] = await db.select({ name: user.name }).from(user).where(eq(user.id, nextUserId));
  if (!next) return;
  const notice = { template: 'approvalPassedOn', vars: { person: next.name } };
  await tellOf(id, userId, 'request_decided', notice, actorUserId);
}

// Gives each request to the owner of its project, else of its team, once the person it waits for is
// gone or may no longer decide on it. Nobody else is told of it, so its agent would go on waiting.
export async function handOverClosedRequests(): Promise<void> {
  const waiting = await db
    .select({
      id: agentApproval.id,
      teamId: agentApproval.teamId,
      projectId: agentApproval.projectId,
      action: agentApproval.action,
      issueId: agentApproval.issueId,
      assigneeUserId: agentApproval.assigneeUserId,
    })
    .from(agentApproval)
    .where(and(eq(agentApproval.status, 'pending'), await outsideLocked()));
  const checked = new Map<string, boolean>();
  for (const request of waiting) {
    const { id, teamId, projectId, assigneeUserId } = request;
    const onWorkItems = isOnWorkItems(request);
    if (assigneeUserId !== null) {
      const key = [assigneeUserId, teamId, projectId, onWorkItems].join();
      const isOpen =
        checked.get(key) ?? (await mayBeAssigned(assigneeUserId, teamId, projectId, onWorkItems));
      checked.set(key, isOpen);
      if (isOpen) continue;
    }
    const owner = await pickAssignee(teamId, projectId, []);
    if (!owner || owner === assigneeUserId) continue;
    try {
      await assign(id, owner, null, { from: assigneeUserId });
    } catch (error) {
      // Decided or passed on meanwhile, by a person or by another api replica.
      if (error instanceof HttpError && error.status === 409) continue;
      console.error('[approvals] a request was not handed over', error);
    }
  }
}

// The requests of runs someone stopped: nobody goes on with what they were for.
export function cancelRunApprovals(runIds: number[], actorUserId: string | null): Promise<void> {
  return cancel(inArray(agentApproval.runId, runIds), actorUserId, { stopped: true });
}

// The requests of a chat its person deleted: no conversation is left to go on with them.
export function cancelChatApprovals(threadId: string, actorUserId: string): Promise<void> {
  return cancel(eq(agentApproval.threadId, threadId), actorUserId);
}

// A request its agent waits for no longer.
export function cancelApproval(id: number, agentUserId: string): Promise<void> {
  return cancel(eq(agentApproval.id, id), agentUserId);
}

// The requests about issues or pages that left their project, whose people decided on them.
export function cancelMovedApprovals(
  moved: { issueIds: number[] } | { documentIds: number[] },
  actorUserId: string,
): Promise<void> {
  if ('issueIds' in moved)
    return cancel(inArray(agentApproval.issueId, moved.issueIds), actorUserId);
  // The tool of an integration can take a `documentId` of its own.
  const ofPages = and(
    isNull(agentApproval.agentToolId),
    inArray(sql`${agentApproval.args}->>'documentId'`, moved.documentIds.map(String)),
  );
  return cancel(ofPages!, actorUserId);
}

async function cancel(
  which: SQL,
  actorUserId: string | null,
  { stopped = false } = {},
): Promise<void> {
  const rows = await db
    .update(agentApproval)
    .set({ status: 'canceled', decidedAt: new Date() })
    .where(and(which, eq(agentApproval.status, 'pending')))
    .returning({
      id: agentApproval.id,
      assigneeUserId: agentApproval.assigneeUserId,
      runId: agentApproval.runId,
    });
  if (rows.length === 0) return;
  // Canceling the last pending request can release a decision on another one.
  if (!stopped) {
    for (const runId of new Set(rows.map((row) => row.runId))) {
      if (runId != null) await continueRun(runId);
    }
  }
  const notice = { template: 'approvalCanceled' };
  for (const { id, assigneeUserId } of rows) {
    await tellOf(id, assigneeUserId, 'request_decided', notice, actorUserId);
  }
  const approvalIds = rows.map((row) => row.id);
  await approvalExtension().changed?.({ type: 'canceled', approvalIds, actorUserId });
}
