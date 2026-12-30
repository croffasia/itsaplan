import { HttpError } from '#shared/lib';
import { cancelChatApprovals } from '../approvals/decide';
import type { ChatMessagePage } from '../model';
import { addFavorite, removeFavorite } from '../chat-favorites';
import {
  deleteThread as deleteExternalThread,
  getThreadMessages as getExternalThreadMessages,
  ownsThread as ownsExternalThread,
  renameThread as renameExternalThread,
} from '../chat/service';
import {
  deleteChatThread,
  getChatThreadMessages,
  ownsChatThread,
  renameChatThread,
} from './runtime/memory';
import { getAgentInProject, type AiAgentRow } from './service';

// What the caller does with one of their own chat threads with an agent. The project routes
// and the home page routes find the agent each their own way, then share these. A thread that
// is not the caller's own is a 404.

type ChatAgent = Pick<AiAgentRow, 'id' | 'kind'>;

// Where a thread of this agent is kept: an external agent's conversations are held by the chat
// feed its runner drains, an internal agent's by the runtime memory.
function threadStore(kind: ChatAgent['kind']) {
  return kind === 'external'
    ? {
        messages: getExternalThreadMessages,
        rename: renameExternalThread,
        remove: deleteExternalThread,
        owns: ownsExternalThread,
      }
    : {
        messages: getChatThreadMessages,
        rename: renameChatThread,
        remove: deleteChatThread,
        owns: ownsChatThread,
      };
}

const notFound = () => new HttpError(404, 'Thread not found');

// The agent of a chat held in a project.
export async function projectChatAgent(agentId: number, projectId: number): Promise<AiAgentRow> {
  const agent = await getAgentInProject(agentId, projectId);
  if (!agent) throw new HttpError(404, 'Agent not found');
  return agent;
}

// Stars a thread, so it stays in the favorites group of the history, or unstars it.
export async function starThread(
  agent: ChatAgent,
  callerId: string,
  threadId: string,
  starred: boolean,
): Promise<void> {
  if (!(await threadStore(agent.kind).owns(threadId, callerId, agent.id))) throw notFound();
  if (starred) await addFavorite(callerId, agent.id, threadId);
  else await removeFavorite(callerId, threadId);
}

export async function threadMessages(
  agent: ChatAgent,
  callerId: string,
  threadId: string,
  page?: number,
): Promise<ChatMessagePage> {
  const messages = await threadStore(agent.kind).messages(threadId, callerId, page);
  if (messages === null) throw notFound();
  return messages;
}

export async function renameThread(
  agent: ChatAgent,
  callerId: string,
  threadId: string,
  title: string,
): Promise<void> {
  if (!(await threadStore(agent.kind).rename(threadId, callerId, title))) throw notFound();
}

// Deletes a thread with its messages, and cancels the requests for approval it waits for.
export async function deleteThread(
  agent: ChatAgent,
  callerId: string,
  threadId: string,
): Promise<void> {
  if (!(await threadStore(agent.kind).remove(threadId, callerId))) throw notFound();
  await cancelChatApprovals(threadId, callerId);
}
