import { onProjectEvent, type ProjectEvent } from '#modules/webhooks/emit';
import { actorId } from '#modules/issues/activity';
import { isAgentUser } from '#modules/agents/core/service';
import { advanceWorkflows, startWorkflowRun } from './engine';
import { claimScheduleFires, triggersOf } from './service';

// What starts and moves the workflow runs: the project's events, handed over by
// onProjectEvent, and a tick for the schedule triggers.

async function onEvent(event: ProjectEvent): Promise<void> {
  if (event.type === 'agent_run.finished') {
    const runs = (await event.load()) as { id: number }[];
    await advanceWorkflows(runs.map((run) => run.id));
    return;
  }
  const triggers = (await triggersOf(event.projectId, 'issue_event')).filter(({ node }) =>
    node.data.events?.includes(event.type as never),
  );
  if (triggers.length === 0) return;
  // An agent's change starts nothing: a step that edits its issue would otherwise start its
  // own workflow again.
  const by = actorId(event.actor);
  if (by && (await isAgentUser(by))) return;
  const payloads = (await event.load()) as { id: number; issueId?: number }[];
  for (const payload of payloads) {
    const issueId = event.type.startsWith('comment.') ? (payload.issueId ?? null) : payload.id;
    const input = `Event ${event.type}:\n\n${JSON.stringify(payload, null, 2)}`;
    for (const { workflowId, node } of triggers) {
      await startWorkflowRun({
        workflowId,
        triggerNodeId: node.id,
        input,
        issueId,
        startedByUserId: by,
      });
    }
  }
}

let installed: (() => void) | null = null;

export function installWorkflowTriggers(): void {
  installed ??= onProjectEvent(onEvent);
}

export function removeWorkflowTriggers(): void {
  installed?.();
  installed = null;
}

const TICK_MS = 30_000;

// Safe with several api replicas: claimScheduleFires hands each window to one of them.
export async function fireSchedules(now = new Date()): Promise<void> {
  for (const fire of await claimScheduleFires(now)) {
    await startWorkflowRun({
      workflowId: fire.workflowId,
      triggerNodeId: fire.triggerNodeId,
      input: `Scheduled run at ${fire.at.toISOString()}`,
      issueId: null,
      startedByUserId: null,
    });
  }
}

export function startWorkflowSchedules(): void {
  setInterval(() => {
    fireSchedules().catch((error: unknown) =>
      console.error('[workflows] schedule tick failed:', error),
    );
  }, TICK_MS);
}
