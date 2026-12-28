import type { CallToolResult } from '@modelcontextprotocol/server';
import type {
  DetailedTask,
  Task,
  TaskAccess,
  TaskStore,
} from '@modelcontextprotocol/server/ext/tasks';
import { NEEDS_APPROVAL } from '#modules/agents/approvals/gate';
import { cancelApproval } from '#modules/agents/approvals/decide';
import { decisionText, readDecision, type Decision } from '#modules/agents/approvals/continue';
import { iso } from '#shared/lib';
import { isRecord, toolError } from './result';

// A client that takes part in MCP tasks waits for a person's decision by itself: the call is
// answered with a task, which is the approval request, and the client polls it until it settles.

const TASK_ID = /^approval-(\d+)$/;

// The request a call waits for, or null when it is done or its agent still has to pick a channel.
export function waitingRequest(result: { structuredContent?: unknown }): number | null {
  const answer = result.structuredContent;
  if (!isRecord(answer)) return null;
  // A held call is answered with an error, the choice of a channel for it with data.
  const held = isRecord(answer.error) ? answer.error.details : answer.data;
  if (!isRecord(held) || held.code !== NEEDS_APPROVAL || held.channels) return null;
  return typeof held.approvalId === 'number' ? held.approvalId : null;
}

function toTask(decision: Decision): Task {
  return {
    taskId: `approval-${decision.id}`,
    status: 'working',
    statusMessage: `Request ${decision.id} waits for a person's approval`,
    createdAt: iso(decision.createdAt),
    lastUpdatedAt: iso(decision.decidedAt ?? decision.createdAt),
    ttlMs: null,
    pollIntervalMs: 5_000,
  };
}

function toResult(decision: Decision): CallToolResult {
  const { id, status, failed, result, comment, decidedBy } = decision;
  const text = decisionText(decision);
  const content = [{ type: 'text' as const, text }];
  if (status === 'approved' && !failed && result !== null) {
    // 203 is the status of no route, so the tool's output schema takes any data with it.
    const data = { approvalId: id, decidedBy, comment, result };
    return { content, structuredContent: { ok: true, status: 203, data } };
  }
  return {
    content,
    isError: true,
    structuredContent: toolError(status === 'approved' ? 502 : 403, text),
  };
}

// The task of a request is read only by the agent that made it, whose bot user is the principal.
async function load(taskId: string, access?: TaskAccess): Promise<Decision | undefined> {
  const id = TASK_ID.exec(taskId)?.[1];
  if (!id || !access?.principal) return undefined;
  return readDecision(Number(id), access.principal);
}

export const approvalTasks: TaskStore = {
  async create({ context, principal }) {
    const decision = await load(`approval-${String(context?.approvalId)}`, { principal });
    if (!decision) throw new Error('No approval request to wait for');
    return toTask(decision);
  },
  async get(taskId, access): Promise<DetailedTask | undefined> {
    const decision = await load(taskId, access);
    if (!decision) return undefined;
    const { statusMessage, ...task } = toTask(decision);
    if (decision.status === 'canceled') return { ...task, status: 'cancelled' };
    if (!decision.settled) return { ...task, statusMessage, status: 'working' };
    return { ...task, status: 'completed', result: toResult(decision) };
  },
  async update(taskId, _responses, access) {
    return (await load(taskId, access)) !== undefined;
  },
  async cancel(taskId, access) {
    const decision = await load(taskId, access);
    if (!decision) return false;
    await cancelApproval(decision.id, access!.principal!);
    return true;
  },
};
