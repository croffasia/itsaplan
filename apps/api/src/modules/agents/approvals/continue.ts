import { agentApproval, agentRun, aiAgent, db, issue, projectDocument, user } from '@repo/db';
import { and, asc, desc, eq, inArray, isNull, lt, ne, notInArray } from 'drizzle-orm';
import { enqueueAgentRun, isForOutsider } from '../core/run-queue';
import { runThreadId } from '../core/runtime/thread-ids';
import { approvalExtension } from './extension';

// How an agent goes on once a person decided on what it asked for: a run gets a run after it,
// in the same conversation, and a chat reads the decisions with its next message.

// An approved call without an answer for this long was cut off with its api process.
const CALL_LIMIT_MS = 15 * 60_000;

// Queues the run that goes on with this one, once this one ended and none of its requests waits any
// more. Both the last decision and the end of the run call it, whichever comes later queues.
export async function continueRun(runId: number): Promise<void> {
  await db.transaction(async (tx) => {
    // Two requests decided at once queue one run between them.
    const [found] = await tx
      .select({
        run: agentRun,
        issueProjectId: issue.projectId,
        documentProjectId: projectDocument.projectId,
      })
      .from(agentRun)
      .leftJoin(issue, and(eq(issue.id, agentRun.issueId), isNull(issue.deletedAt)))
      .leftJoin(projectDocument, eq(projectDocument.id, agentRun.documentId))
      .where(eq(agentRun.id, runId))
      .for('update', { of: agentRun });
    if (!found || found.run.status === 'canceled' || found.run.status === 'pending') return;
    const { run, issueProjectId, documentProjectId } = found;
    const rows = await tx
      .select({
        id: agentApproval.id,
        status: agentApproval.status,
        result: agentApproval.result,
        decidedAt: agentApproval.decidedAt,
        decidedByUserId: agentApproval.decidedByUserId,
      })
      .from(agentApproval)
      .where(and(eq(agentApproval.runId, runId), isNull(agentApproval.continuedRunId)))
      .orderBy(asc(agentApproval.decidedAt));
    const decided = rows.filter(({ status }) => status !== 'canceled');
    if (decided.length === 0 || !rows.every(isSettled)) return;
    // What moved to another project since is no longer for a run of this one.
    const issueMoved = run.issueId != null && issueProjectId !== run.projectId;
    const documentMoved = run.documentId != null && documentProjectId !== run.projectId;
    // Who the run is for can have stopped reading internal comments since, and the conversation
    // it shares with the team recalls them.
    const isShared = run.threadId === runThreadId(run);
    const threadId =
      isShared && (await isForOutsider(run))
        ? runThreadId({ ...run, openOnly: true })
        : run.threadId;
    const nextRunId = await enqueueAgentRun(
      {
        agentId: run.agentId,
        projectId: run.projectId,
        issueId: issueMoved ? null : run.issueId,
        sourceActivityId: issueMoved ? null : run.sourceActivityId,
        documentId: documentMoved ? undefined : (run.documentId ?? undefined),
        sourceDocumentCommentId: documentMoved
          ? undefined
          : (run.sourceDocumentCommentId ?? undefined),
        initiativeId: run.initiativeId ?? undefined,
        requestedByUserId: run.requestedByUserId,
        startedByUserId: decided.at(-1)!.decidedByUserId,
        parentRunId: run.id,
        scheduleId: run.scheduleId,
        prompt: run.prompt,
        trigger: 'approval',
        conversation: { id: threadId, continues: true },
      },
      tx,
    );
    await tx
      .update(agentApproval)
      .set({ continuedRunId: nextRunId })
      .where(
        inArray(
          agentApproval.id,
          decided.map((row) => row.id),
        ),
      );
    await approvalExtension().continued?.(runId, nextRunId, tx);
  });
}

// Goes on with the runs whose api process stopped after a decision, before it queued the next run.
export async function continueInterruptedRuns(): Promise<void> {
  const rows = await db
    .selectDistinct({ runId: agentApproval.runId })
    .from(agentApproval)
    .innerJoin(agentRun, eq(agentRun.id, agentApproval.runId))
    .where(
      and(
        inArray(agentApproval.status, ['approved', 'rejected']),
        isNull(agentApproval.continuedRunId),
        lt(agentApproval.decidedAt, new Date(Date.now() - CALL_LIMIT_MS)),
        notInArray(agentRun.status, ['pending', 'canceled']),
      ),
    );
  for (const row of rows) await continueRun(row.runId!);
}

// The runs among these whose work is not over: a person has not decided on what they asked for,
// or the run after them is not queued yet.
export async function unfinishedRuns(runIds: number[]): Promise<Set<number>> {
  if (runIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ runId: agentApproval.runId })
    .from(agentApproval)
    .innerJoin(agentRun, eq(agentRun.id, agentApproval.runId))
    .where(
      and(
        inArray(agentApproval.runId, runIds),
        isNull(agentApproval.continuedRunId),
        ne(agentApproval.status, 'canceled'),
        ne(agentRun.status, 'canceled'),
      ),
    );
  return new Set(rows.map((row) => row.runId!));
}

const SHOWN = 4_000;
const cut = (text: string) => (text.length > SHOWN ? `${text.slice(0, SHOWN)}…` : text);

// What a request came to, for its agent. Only a decided one has it.
export function decisionText(row: DecidedRow): string {
  const by = row.decidedBy ? ` by ${row.decidedBy}` : '';
  const said = row.comment ? ` Their comment: "${row.comment}"` : '';
  const request = `Request ${row.id}, ${row.tool} ${cut(JSON.stringify(row.args))}`;
  if (row.status === 'rejected') return `${request}\nRejected${by}. It was not done.${said}`;
  if (row.result === null) {
    if (!isSettled(row)) return `${request}\nApproved${by} and still in progress.${said}`;
    return `${request}\nApproved${by}, but it was cut off. Check whether it was done.${said}`;
  }
  const outcome = row.failed
    ? `Approved${by}, but it failed.${said} The error:`
    : `Approved${by} and done.${said} The result:`;
  return [request, outcome, cut(row.result)].join('\n');
}

function decidedRows() {
  return db
    .select({
      id: agentApproval.id,
      tool: agentApproval.tool,
      args: agentApproval.args,
      status: agentApproval.status,
      failed: agentApproval.failed,
      result: agentApproval.result,
      comment: agentApproval.comment,
      createdAt: agentApproval.createdAt,
      decidedAt: agentApproval.decidedAt,
      decidedBy: user.name,
    })
    .from(agentApproval)
    .leftJoin(user, eq(user.id, agentApproval.decidedByUserId));
}

type DecidedRow = Awaited<ReturnType<typeof decidedRows>>[number];

// An approved request is settled once its call answered, or was cut off with its api process.
const isSettled = ({
  status,
  result,
  decidedAt,
}: Pick<DecidedRow, 'status' | 'result' | 'decidedAt'>) =>
  status === 'approved'
    ? result !== null || Date.now() - decidedAt!.getTime() >= CALL_LIMIT_MS
    : status !== 'pending';

export type Decision = DecidedRow & { settled: boolean };

// A request as its agent waits for it, by the agent's bot user.
export async function readDecision(id: number, agentUserId: string): Promise<Decision | undefined> {
  const [row] = await decidedRows()
    .innerJoin(aiAgent, eq(aiAgent.id, agentApproval.agentId))
    .where(and(eq(agentApproval.id, id), eq(aiAgent.userId, agentUserId)));
  return row && { ...row, settled: isSettled(row) };
}

const NOTE =
  'Do not call an approved action again. Do not send a rejected one again unless you changed ' +
  'what the comment asks for.';

// What a run queued by continueRun is told before its task.
export async function runDecisions(runId: number): Promise<string | null> {
  const rows = await decidedRows()
    .where(eq(agentApproval.continuedRunId, runId))
    .orderBy(asc(agentApproval.id));
  if (rows.length === 0) return null;
  return [
    'You worked on the task below and asked a person to approve some of your actions. They ' +
      'decided. Go on from where you stopped and finish the task.',
    NOTE,
    ...rows.map(decisionText),
    'The task:',
  ].join('\n\n');
}

const CHAT_DECISIONS = 5;

// A decision on an older request can be the latest one the chat needs to know about.
export async function chatDecisions(threadId: string): Promise<string | null> {
  const rows = await decidedRows()
    .where(
      and(
        eq(agentApproval.threadId, threadId),
        inArray(agentApproval.status, ['approved', 'rejected']),
      ),
    )
    .orderBy(desc(agentApproval.decidedAt), desc(agentApproval.id))
    .limit(CHAT_DECISIONS);
  if (rows.length === 0) return null;
  return [
    'What people decided on the actions you asked to approve in this chat:',
    NOTE,
    ...rows.reverse().map(decisionText),
  ].join('\n\n');
}
