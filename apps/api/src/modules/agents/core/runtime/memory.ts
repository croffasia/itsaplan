import { Memory } from '@mastra/memory';
import { agentChatFavorite, agentChatUsage, db } from '@repo/db';
import { sql, type SQL } from 'drizzle-orm';
import { appendTextPart, toolArgsText, toolText } from '../../chat-parts';
import { deleteContextUsage } from '../../chat-usage';
import { deleteFavorite } from '../../chat-favorites';
import { toIso } from '../helpers/dates';
import { getStore } from './store';
import type { ChatMessageDTO, ChatMessagePage, ChatPart } from '../../model';

// Conversation memory for internal agents. Threads and their messages are
// persisted in a Postgres-backed store (Mastra manages its own tables), reusing
// DATABASE_URL. When an agent has memory enabled, a run recalls the last N
// messages of the given thread. Only the recency window is used (no semantic
// recall), so no vector store is required.
//
// Every thread carries metadata binding it to what it belongs to: the agent and
// project always, the issue or schedule for an autonomous run, plus the kind (a UI
// chat or a run). Two things read it. The chat history lists a user's own
// conversations with one agent — the thread's resourceId is the caller's user id, so
// filtering by (resourceId, agentId, kind "chat") returns exactly those. And deleting
// any of those bindings deletes the threads bound to it, since Mastra's tables carry
// no foreign keys of ours.

// Default recency window when an agent has memory enabled but no count set.
export const DEFAULT_LAST_MESSAGES = 20;

// The length a title is cut to, the same for one the agent was given and one a member
// typed.
const TITLE_LIMIT = 80;

export function buildMemory(lastMessages: number): Memory {
  return new Memory({
    storage: getStore(),
    options: { lastMessages, semanticRecall: false },
  });
}

// A single shared Memory instance for reading threads and messages (listing,
// hydrating a conversation). Reads do not depend on the recency window, so any
// lastMessages value works; it shares the same PostgresStore as the run memory.
let readMemory: Memory | null = null;

function getReadMemory(): Memory {
  if (!readMemory) readMemory = buildMemory(DEFAULT_LAST_MESSAGES);
  return readMemory;
}

// What a thread is bound to, written when it is created. `kind` separates a UI
// conversation from an autonomous run thread; `issueId` and `scheduleId` are set for
// an issue run and a scheduled run.
// `projectId` is null for a chat across several projects.
type ThreadMeta = {
  agentId: number;
  projectId: number | null;
  kind: 'chat' | 'run';
  issueId?: number;
  scheduleId?: number;
};

// Creates the thread with its bindings and an initial title (the first prompt,
// truncated) unless it already exists, so continuing a conversation leaves its
// metadata and title alone.
export async function ensureThread(
  threadId: string,
  resourceId: string,
  meta: ThreadMeta,
  title: string,
): Promise<void> {
  const memory = getReadMemory();
  if (await memory.getThreadById({ threadId })) return;
  // Mentions and delegations share the issue thread with runs started by a schedule.
  const metadata = { ...meta };
  if (metadata.issueId != null) delete metadata.scheduleId;
  await memory.createThread({
    threadId,
    resourceId,
    title: title.slice(0, TITLE_LIMIT),
    metadata,
    saveThread: true,
  });
}

// Renames one of the caller's chat threads. Returns false when the thread does not
// exist or belongs to someone else, so the caller maps it to a 404.
export async function renameChatThread(
  threadId: string,
  resourceId: string,
  title: string,
): Promise<boolean> {
  const memory = getReadMemory();
  const thread = await memory.getThreadById({ threadId, resourceId });
  if (!thread) return false;
  await memory.updateThread({ id: threadId, title: title.slice(0, TITLE_LIMIT) });
  return true;
}

// Deletes one of the caller's chat threads with its messages. Returns false when the
// thread does not exist or belongs to someone else, so the caller maps it to a 404.
export async function deleteChatThread(threadId: string, resourceId: string): Promise<boolean> {
  const memory = getReadMemory();
  const thread = await memory.getThreadById({ threadId, resourceId });
  if (!thread) return false;
  await memory.deleteThread(threadId);
  await deleteContextUsage(threadId);
  await deleteFavorite(threadId);
  return true;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ThreadBinding =
  'agentId' | 'projectId' | 'issueId' | 'scheduleId' | 'documentId' | 'initiativeId' | 'userId';

function threadMatch(binding: ThreadBinding, id: number | string): SQL {
  if (binding === 'userId') return sql`"resourceId" = ${id}`;
  // Pages and initiatives are named only in the thread id (see thread-ids).
  if (binding === 'documentId') return sql`starts_with(id, ${`document:${id}:`})`;
  if (binding === 'initiativeId') return sql`starts_with(id, ${`initiative:${id}:`})`;
  // Containment, as in Mastra's own filter, so the GIN index on metadata is used.
  return sql`metadata @> ${JSON.stringify({ [binding]: id })}::jsonb`;
}

// Deletes every thread bound to the given agents, projects, issues, pages, initiatives or
// schedules, or owned by the given users, with its messages, context size and stars, in the
// caller's transaction.
//
// The SQL deletes from Mastra's tables directly, without Memory.deleteThread. Keep it
// compatible with their schema (TABLE_SCHEMAS in @mastra/core) on every Mastra upgrade;
// thread-cleanup.test.ts checks it.
export async function deleteThreadsWhere(
  tx: Transaction,
  binding: ThreadBinding,
  ids: readonly (number | string)[],
): Promise<void> {
  if (ids.length === 0) return;
  // Mastra creates its tables on first use, so an instance whose agents never ran has none.
  const [found] = await tx.execute<{ exists: boolean }>(
    sql`SELECT to_regclass('public.mastra_threads') IS NOT NULL AS exists`,
  );
  if (!found?.exists) return;
  const matches = sql.join(
    ids.map((id) => threadMatch(binding, id)),
    sql` OR `,
  );
  // Older issue threads can carry the id of the schedule that started them.
  const bound =
    binding === 'scheduleId' ? sql`(${matches}) AND metadata->>'issueId' IS NULL` : matches;
  // A subquery, not a list of thread ids: a project can hold more threads than a query
  // takes parameters.
  const threadIds = sql`(SELECT id FROM public.mastra_threads WHERE ${bound})`;
  await tx.execute(sql`DELETE FROM public.mastra_messages WHERE thread_id IN ${threadIds}`);
  await tx.delete(agentChatUsage).where(sql`${agentChatUsage.threadId} IN ${threadIds}`);
  await tx.delete(agentChatFavorite).where(sql`${agentChatFavorite.threadId} IN ${threadIds}`);
  await tx.execute(sql`DELETE FROM public.mastra_threads WHERE ${bound}`);
}

// Deletes the threads with their messages and the context sizes kept for them.
export async function deleteThreads(ids: readonly string[]): Promise<void> {
  const memory = getReadMemory();
  for (const id of ids) {
    await memory.deleteThread(id);
    await deleteContextUsage(id);
  }
}

// Whether the conversation is the caller's own with this agent, which is what a star is
// checked against.
export async function ownsChatThread(
  threadId: string,
  resourceId: string,
  agentId: number,
): Promise<boolean> {
  const thread = await getReadMemory().getThreadById({ threadId, resourceId });
  return thread?.metadata?.agentId === agentId;
}

// Loads the transcript of one chat thread for the given owner. Returns null when
// the thread does not exist or is not owned by resourceId (so the caller maps it to
// a 404). Messages come back oldest first.
export async function getChatThreadMessages(
  threadId: string,
  resourceId: string,
  page = 0,
): Promise<ChatMessagePage | null> {
  const memory = getReadMemory();
  const thread = await memory.getThreadById({ threadId, resourceId });
  if (!thread) return null;
  const { messages, hasMore } = await memory.recall({
    threadId,
    resourceId,
    page,
    perPage: 25,
    threadConfig: { lastMessages: false, semanticRecall: false },
    includeSystemReminders: false,
  });
  const out: ChatMessageDTO[] = [];
  for (const m of messages) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const parts = messageParts(m.content);
    if (parts.length > 0) {
      out.push({ id: m.id, role: m.role, parts, createdAt: toIso(m.createdAt) });
    }
  }
  return { items: out, nextPage: hasMore ? page + 1 : null };
}

// As much of a stored Mastra v2 message part as the chat reads.
type StoredPart = {
  type?: unknown;
  text?: unknown;
  toolInvocation?: { toolCallId?: unknown; toolName?: unknown; args?: unknown; result?: unknown };
};

// Reads a Mastra v2 message into the parts the chat shows: its text and the tool calls
// it made, in the order they are stored. Falls back to the flat content string of a
// message kept without parts.
function messageParts(content: unknown): ChatPart[] {
  if (!content || typeof content !== 'object') return [];
  const { parts, content: flat } = content as { parts?: unknown; content?: unknown };
  const out: ChatPart[] = [];
  for (const part of Array.isArray(parts) ? parts : []) {
    if (!part || typeof part !== 'object') continue;
    const { type, text, toolInvocation } = part as StoredPart;
    if (type === 'text' && typeof text === 'string') {
      appendTextPart(out, text);
    } else if (type === 'tool-invocation' && typeof toolInvocation?.toolName === 'string') {
      out.push({
        type: 'tool',
        toolCallId: String(toolInvocation.toolCallId ?? ''),
        toolName: toolInvocation.toolName,
        args: toolArgsText(toolInvocation.args),
        result: toolText(toolInvocation.result),
      });
    }
  }
  if (out.length > 0) return out;
  return typeof flat === 'string' && flat ? [{ type: 'text', text: flat }] : [];
}
