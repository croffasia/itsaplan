// Conversation thread ids. The id says what the conversation is scoped to, so a run
// picks the thread it continues without a lookup, and a chat thread is checked against
// its caller by reading the id alone.

// A chat thread belongs to one (agent, user) pair; the uuid separates a user's several
// conversations with the same agent.
export function newChatThreadId(agentId: number, userId: string): string {
  return `chat:${agentId}:${userId}:${crypto.randomUUID()}`;
}

export function isChatThreadId(threadId: string): boolean {
  return threadId.startsWith('chat:');
}

// Whether the chat thread id was issued for this (agent, caller) pair. A caller can
// only mint an id carrying their own user id, so a mismatch means the thread is someone
// else's chat or an autonomous run thread, and the caller gets a 404.
export function isOwnChatThread(threadId: string, agentId: number, userId: string): boolean {
  return threadId.startsWith(`chat:${agentId}:${userId}:`);
}

// Whether the thread belongs to an email run. The worker names it as it queues the run, and a run
// that goes on after a decision keeps it.
export function isEmailThreadId(threadId: string): boolean {
  return threadId.startsWith('email:');
}

// The thread an autonomous run continues, named as it is queued: one per (agent, issue,
// project) for an issue run, one per (agent, document, project) for a mention in a page's
// comments, one per (agent, initiative, project) for a mention in an initiative's, and one per
// (agent, schedule) for a scheduled run. An issue or a page keeps its id when it moves, and an
// initiative's runs work in different projects, so the project is in their ids: a run in one
// project does not recall what the agent read in another. The memory hands a thread only to the
// agent that created it, and a schedule's agent can change, so the new agent starts its own
// thread while a run the previous one still has queued finishes in its.
// Repeated runs then build on what the agent did before, and a retry sees how the failed
// attempt ended. A run with none of them, a task sent through the API, gets a thread of its
// own. The worker queues a cron run with `schedule:<id>:<agentId>`.
// `openOnly` is for a run for someone who does not read the internal comments of the project. It
// gets a thread apart, since the other one recalls what the agent read in those comments.
export function runThreadId(run: {
  agentId: number;
  issueId?: number | null;
  documentId?: number | null;
  initiativeId?: number | null;
  projectId: number;
  scheduleId?: number | null;
  openOnly?: boolean;
}): string {
  const agent = run.openOnly ? `${run.agentId}:open` : run.agentId;
  if (run.issueId != null) return `issue:${run.issueId}:${run.projectId}:${agent}`;
  if (run.documentId != null) return `document:${run.documentId}:${run.projectId}:${agent}`;
  if (run.initiativeId != null) return `initiative:${run.initiativeId}:${run.projectId}:${agent}`;
  if (run.scheduleId != null) return `schedule:${run.scheduleId}:${agent}`;
  return `run:${crypto.randomUUID()}`;
}
