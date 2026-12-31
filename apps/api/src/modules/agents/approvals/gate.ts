import {
  agentApproval,
  agentRun,
  aiAgent,
  db,
  issueActivity,
  issueAttachment,
  type DbExecutor,
} from '@repo/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Elysia } from 'elysia';
import type { ToolEffect } from '@repo/agent-tools';
import { getMcpApp } from '#mcp/app-ref';
import { routeTools } from '#mcp/generate';
import { authContext, type SessionUser } from '#shared/auth-context';
import { HttpError } from '#shared/lib';
import type { CycleHold } from '#modules/cycles/access';
import type { SpaceAccess } from '#modules/documents/space';
import { agentOfUser } from '../core/service';
import { currentWork, namedRunWork, type AgentWork } from '../core/run-initiator';
import { isOnWorkItems, pickAssignee } from './access';
import { approvalExtension, type ChannelChoice } from './extension';
import { issuesOfCall, type CalledIssue } from './issues';
import { tellOf } from './notices';
import { argumentNames, isRowId, reachedProjects } from './refs';
import { asksFirst, CHOOSE_CHANNEL, routeEffect, ruleActionFor, SIDE_ROUTES } from './rules';
import { subjectOf, type Caller } from './subjects';

// Stops an agent's call of an action its team wants a person to approve, and stores it as a
// request. Every call of a route passes `approvalGate`, over MCP, from an internal agent and
// over the REST API alike; a call of a configured tool passes `holdToolCall`.

export const NEEDS_APPROVAL = 'needs_approval';

interface HeldCall {
  agent: { id: number; teamId: number };
  action: string;
  title: string;
  tool: string;
  // The address of a route tool.
  path?: string;
  agentToolId: number | null;
  args: Record<string, unknown>;
  projectId: number | null;
  issueIds: number[];
  work: AgentWork | null;
}

// What an agent does until the decision, and where it hears of it.
function untilDecided(work: AgentWork | null): string {
  if (work?.runId != null) {
    return (
      'Do the rest of the work that does not depend on it and finish. In a comment or an answer ' +
      'say that you sent a request for approval, never that the action is done or will be done. ' +
      'You are started again with the decision.'
    );
  }
  if (work?.threadId) {
    return (
      'Tell the person in one sentence that the action waits for approval. The chat goes on ' +
      'after the decision.'
    );
  }
  return 'Read the decision later with get_agent_approval.';
}

// What the agent is told: the request's number, and the channels it picks one of.
function needsApproval(
  approvalId: number,
  work: AgentWork | null,
  channels: ChannelChoice[] = [],
): HttpError {
  const lines = [
    `Not done yet: this action needs a person's approval. It is sent as request ${approvalId}. ` +
      'Once approved it is carried out as sent, so do not call it again.',
  ];
  if (channels.length > 0) {
    lines.push(
      `Your next call is ${CHOOSE_CHANNEL} with approvalId ${approvalId} and, as channelId, the id ` +
        'of the one of `channels` whose description fits the action, or null when none does. The ' +
        'request is in no channel until you make that call.',
    );
  }
  lines.push(untilDecided(work));
  return new HttpError(403, lines.join(' '), NEEDS_APPROVAL, undefined, {
    approvalId,
    ...(channels.length > 0 ? { channels } : {}),
  });
}

export async function holdToolCall(call: {
  agent: { id: number; teamId: number };
  action: string;
  title: string;
  effect: ToolEffect | undefined;
  tool: string;
  agentToolId: number;
  args: Record<string, unknown>;
}): Promise<void> {
  const { effect, ...held } = call;
  if (!effect || !(await asksFirst(call.agent.teamId, call.action))) return;
  throw await hold({ ...held, projectId: null, issueIds: [], work: currentWork() });
}

const callerOf = (agent: { userId: string; teamId: number }, work: AgentWork | null): Caller => ({
  ...agent,
  boundProjectIds: work?.projectIds ?? null,
});

// Whether the call writes an internal comment or file, answers an internal comment or changes one.
async function isInternalCall(args: Record<string, unknown>): Promise<boolean> {
  if (args.internal === true) return true;
  // A comment of a page has a uuid; a trash route passes its id as a string next to `kind`.
  const trashCommentId =
    args.kind === 'comment' && typeof args.id === 'string' && /^\d+$/.test(args.id)
      ? Number(args.id)
      : undefined;
  const commentIds = [args.commentId, args.replyToId, trashCommentId].filter(isRowId);
  const publicId =
    typeof args.publicId === 'string'
      ? args.publicId
      : args.kind === 'attachment' && typeof args.id === 'string'
        ? args.id
        : null;
  const [comments, files] = await Promise.all([
    commentIds.length > 0
      ? db.$count(issueActivity, and(inArray(issueActivity.id, commentIds), issueActivity.internal))
      : 0,
    publicId !== null
      ? db.$count(
          issueAttachment,
          and(
            sql`${issueAttachment.publicId}::text = ${publicId.toLowerCase()}`,
            issueAttachment.internal,
          ),
        )
      : 0,
  ]);
  return comments + files > 0;
}

async function hold(call: HeldCall): Promise<HttpError> {
  const { agent, work, action, title, tool, agentToolId } = call;
  // Without undefined values and with dates as text, as jsonb keeps them.
  const args = JSON.parse(JSON.stringify(call.args)) as Record<string, unknown>;
  const same = await openRequest(call, args);
  if (same) return needsApproval(same.id, work);

  const [[bot], [run]] = await Promise.all([
    db
      .select({ ownerUserId: aiAgent.ownerUserId, userId: aiAgent.userId })
      .from(aiAgent)
      .where(eq(aiAgent.id, agent.id)),
    work?.runId == null
      ? []
      : db
          .select({
            projectId: agentRun.projectId,
            issueId: agentRun.issueId,
            internal: agentRun.internal,
          })
          .from(agentRun)
          .where(eq(agentRun.id, work.runId)),
  ]);
  const caller = callerOf({ userId: bot.userId, teamId: agent.teamId }, work);
  const named = call.projectId ?? run?.projectId;
  const reached = named != null ? [named] : (work?.projectIds ?? (await reachedProjects(caller)));
  const only = reached.length === 1 ? reached[0] : null;
  const runIssue = run && run.projectId === only ? run.issueId : null;
  const issueId = call.issueIds.length === 1 ? call.issueIds[0] : runIssue;
  const initiator = work?.initiator ?? null;
  const routed = await approvalExtension().route?.({
    projectIds: reached,
    action,
    issueIds: call.issueIds.length === 0 && runIssue != null ? [runIssue] : call.issueIds,
    requestedByUserId: initiator,
  });
  const projectId = only ?? routed?.projectId ?? null;
  const assigneeUserId = await pickAssignee(
    agent.teamId,
    projectId,
    [routed?.assigneeUserId ?? null, initiator, bot.ownerUserId],
    isOnWorkItems({ action, issueId }),
  );
  const subject = call.path
    ? await subjectOf({ name: action, path: call.path }, args, caller, projectId).catch((error) => {
        if (error instanceof HttpError) throw error;
        // Without its card a request still tells what the action is called with.
        console.error('[approvals] the object of a request was not read', error);
        return null;
      })
    : null;
  // What an agent passes on in an internal run can quote the comment that started it. In another
  // project whoever asked may read nothing internal, and still decides on the call.
  const [refs, internal] = await Promise.all([
    argumentNames(args, caller, subject?.kind),
    (run?.internal && run.projectId === projectId) || isInternalCall(args),
  ]);
  const created = await db.transaction(async (tx) => {
    // Concurrent repeats can both pass the first lookup. Serialize the final check and insert.
    await tx
      .select({ id: aiAgent.id })
      .from(aiAgent)
      .where(eq(aiAgent.id, agent.id))
      .for('no key update');
    const existing = await openRequest(call, args, tx);
    if (existing) return { id: existing.id, fresh: false };
    if (work?.runId != null) {
      // Whoever stops the run waits for this lock, and then cancels the request with it.
      const [now] = await tx
        .select({ status: agentRun.status })
        .from(agentRun)
        .where(eq(agentRun.id, work.runId))
        .for('share');
      if (!now || now.status === 'canceled') throw new HttpError(409, 'This run was stopped');
    }
    const [row] = await tx
      .insert(agentApproval)
      .values({
        teamId: agent.teamId,
        projectId,
        agentId: agent.id,
        runId: work?.runId,
        threadId: work?.threadId,
        issueId,
        requestedByUserId: initiator,
        assigneeUserId,
        channelId: routed?.channelId,
        action,
        title,
        refs,
        subject,
        tool,
        agentToolId,
        args,
        internal,
        boundProjectIds: caller.boundProjectIds,
      })
      .returning({ id: agentApproval.id });
    return { id: row.id, fresh: true };
  });
  if (!created.fresh) return needsApproval(created.id, work);
  await tellOf(
    created.id,
    assigneeUserId,
    'request_received',
    { template: 'approvalReceived' },
    bot.userId,
  );
  await approvalExtension().changed?.({
    type: 'created',
    approvalIds: [created.id],
    actorUserId: bot.userId,
  });
  return needsApproval(created.id, work, routed?.choices);
}

// The request that waits already for the same call. Another run or chat makes one of its own, since
// each goes on with its own decision.
async function openRequest(
  { agent, action, agentToolId, work }: HeldCall,
  args: Record<string, unknown>,
  executor: DbExecutor = db,
): Promise<{ id: number } | undefined> {
  const [same] = await executor
    .select({ id: agentApproval.id })
    .from(agentApproval)
    .where(
      and(
        eq(agentApproval.teamId, agent.teamId),
        eq(agentApproval.agentId, agent.id),
        eq(agentApproval.status, 'pending'),
        eq(agentApproval.action, action),
        work?.runId == null ? isNull(agentApproval.runId) : eq(agentApproval.runId, work.runId),
        work?.threadId ? eq(agentApproval.threadId, work.threadId) : isNull(agentApproval.threadId),
        agentToolId == null
          ? isNull(agentApproval.agentToolId)
          : eq(agentApproval.agentToolId, agentToolId),
        eq(agentApproval.args, sql`${JSON.stringify(args)}::jsonb`),
      ),
    )
    .limit(1);
  return same;
}

type RouteContext = {
  request: Request;
  route: string;
  user?: SessionUser | null;
  params?: unknown;
  query?: unknown;
  body?: unknown;
  project?: { id: number };
  projectId?: number | null;
  // What the guards of a page and of a cycle resolve.
  docs?: SpaceAccess;
  hold?: CycleHold;
};

type RouteHook = { fn: (context: RouteContext) => unknown };

// The access checks a route runs before its handler, in the order it runs them.
const checksOf = new WeakMap<object, Map<string, RouteHook[]>>();

function routeChecks(method: string, path: string): RouteHook[] {
  const app = getMcpApp();
  let byRoute = checksOf.get(app);
  if (!byRoute) {
    byRoute = new Map(
      app.routes.map((route) => [
        `${route.method} ${route.path}`,
        [(route.hooks as { beforeHandle?: RouteHook | RouteHook[] }).beforeHandle ?? []].flat(),
      ]),
    );
    checksOf.set(app, byRoute);
  }
  const hooks = byRoute.get(`${method} ${path}`) ?? [];
  return hooks.slice(hooks.findIndex((hook) => hook.fn === (holdRouteCall as unknown)) + 1);
}

// Runs before the route's own checks, so it runs them itself: a person is asked only about a
// call the agent has the right to make, and the handler of a held call never runs.
async function holdRouteCall(context: RouteContext): Promise<void> {
  const { request, route } = context;
  // An agent signs in with an API key. An approved call has none: see `setActingUser`.
  if (!request.headers.has('x-api-key')) return;
  const tool = routeTools(getMcpApp()).find(
    (candidate) => candidate.method === request.method && candidate.path === route,
  );
  const sideRoutes = { ...SIDE_ROUTES, ...approvalExtension().sideRoutes };
  const action = tool ? routeEffect(tool) && tool.name : sideRoutes[`${request.method} ${route}`];
  if (!action) return;
  const checked = { ...context };
  const checks = routeChecks(request.method, route);
  // An extension's route signs the caller in among its own checks.
  while (!checked.user && checks.length > 0) {
    Object.assign(checked, await checks.shift()!.fn(checked));
  }
  const agent = checked.user && (await agentOfUser(checked.user.id));
  const ruleAction = tool ? ruleActionFor(action) : action;
  if (!checked.user || !agent || !(await asksFirst(agent.teamId, ruleAction))) return;
  if (!tool) {
    throw new HttpError(403, `A person approves this first. Call ${action} to ask for it.`);
  }
  for (const { fn } of checks) Object.assign(checked, await fn(checked));
  const args = {
    ...(checked.query as object),
    ...(checked.body as object),
    ...(checked.params as object),
  } as Record<string, unknown>;
  const work = currentWork() ?? (await namedRunWork(checked.user.id, request.headers));
  const caller = callerOf({ userId: checked.user.id, teamId: agent.teamId }, work);
  const issues = await reachedIssues(action, args, projectOf(checked), caller);
  const projectId = projectOf(checked) ?? issues[0]?.projectId ?? null;
  throw await hold({
    agent,
    action,
    title: tool.annotations.title ?? tool.name,
    tool: tool.name,
    path: tool.path,
    agentToolId: null,
    args,
    projectId,
    issueIds: issues.filter((issue) => issue.projectId === projectId).map((issue) => issue.id),
    work,
  });
}

function projectOf({ project, projectId, docs, hold }: RouteContext): number | null {
  const ofCycle = hold && 'projectId' in hold.owner ? hold.owner.projectId : null;
  return project?.id ?? projectId ?? docs?.space.projectId ?? ofCycle;
}

// The issues a call is about. The route's own checks may not have looked at them, so those the agent
// does not reach are left out.
async function reachedIssues(
  action: string,
  args: Record<string, unknown>,
  projectId: number | null,
  caller: Caller,
): Promise<CalledIssue[]> {
  const issues = await issuesOfCall(action, args, projectId);
  if (issues.length === 0) return [];
  const reached = await reachedProjects(caller);
  return issues.filter((issue) => reached.includes(issue.projectId));
}

const COMMENT_ROUTES = [
  '/issues/:issueId/comments',
  '/initiatives/:initiativeId/comments',
  '/documents/:documentId/comments',
];

// The comment a run wrote after it asked for something is where people read of the request, so the
// request is shown under it.
async function tellIn(context: RouteContext & { response?: unknown }): Promise<void> {
  const { request, route, user, response } = context;
  if (request.method !== 'POST' || !COMMENT_ROUTES.includes(route)) return;
  if (!user || !request.headers.has('x-api-key')) return;
  const commentId = (response as { id?: number | string } | undefined)?.id;
  const agent = commentId != null && (await agentOfUser(user.id));
  if (!agent) return;
  const work = currentWork() ?? (await namedRunWork(user.id, request.headers));
  if (work?.runId == null) return;
  await db
    .update(agentApproval)
    .set({ commentId: String(commentId) })
    .where(
      and(
        eq(agentApproval.agentId, agent.id),
        eq(agentApproval.runId, work.runId),
        isNull(agentApproval.commentId),
      ),
    );
}

export const approvalGate = new Elysia({ name: 'approval-gate' })
  .use(authContext)
  .onBeforeHandle({ as: 'global' }, holdRouteCall)
  .onAfterHandle({ as: 'global' }, tellIn);
