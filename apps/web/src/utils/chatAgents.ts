import type { ChatAgent } from '@/lib/api/endpoints/agents';

// Whether a chat offers the agent to the person: its chat is on and it takes their work. An
// external agent available only to its owner takes no one else's, unless the owner's account
// is gone, as isTriggerableBy rules in the api.
export function offersChat(agent: ChatAgent, userId: string | null): boolean {
  if (!agent.chatEnabled) return false;
  if (agent.kind === 'internal' || agent.runnerScope !== 'owner' || !agent.ownerUserId) return true;
  return agent.ownerUserId === userId;
}
