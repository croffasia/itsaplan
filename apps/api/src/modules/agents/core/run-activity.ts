import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { recordActivityEntries, textSide, type ActivityInput } from '#modules/issues/activity';
import { getIssue, updateIssue } from '#modules/issues/service';
import type { AgentRunTrigger } from '../model';
import { isProjectAgent } from './service';

interface IssueRun {
  id: number;
  issueId: number | null;
  agentUserId: string;
}

// What happens on the issue when an agent takes a queued run of it, called for the first
// attempt it takes only: a later one is the same task handed out again. A schedule's run
// on an issue first makes the agent the issue's delegate, so the issue shows which agent
// works on it.
export async function agentRunStarted(run: IssueRun & { trigger: AgentRunTrigger }): Promise<void> {
  if (run.issueId == null) return;
  if (run.trigger === 'status' || run.trigger === 'event') {
    await delegateToAgent(run.issueId, run.agentUserId);
  }
  await recordOnIssue(run, { action: 'agent_started' });
}

// The agent sets itself, so the delegation does not queue a second run. An agent that
// has left the project since its run was queued cannot be the delegate.
async function delegateToAgent(issueId: number, agentUserId: string): Promise<void> {
  const row = await getIssue(issueId);
  if (!row || row.delegateUserId === agentUserId) return;
  if (!(await isProjectAgent(row.projectId, agentUserId))) return;
  await updateIssue(issueId, { delegateUserId: agentUserId }, agentUserId);
}

// Records how the agent's run of the issue ended.
export async function recordAgentRunFinished(
  run: IssueRun,
  status: 'success' | 'failed',
): Promise<void> {
  await recordOnIssue(run, { action: 'agent_finished', subject: textSide(status) });
}

// The entry about an internal run is internal too: it would tell of the comment that started it.
async function recordOnIssue(
  { id, issueId, agentUserId }: IssueRun,
  event: ActivityInput,
): Promise<void> {
  if (issueId == null) return;
  const [run] = await db
    .select({ internal: agentRun.internal })
    .from(agentRun)
    .where(eq(agentRun.id, id));
  await recordActivityEntries([{ issueId, event, internal: run?.internal }], agentUserId);
}
