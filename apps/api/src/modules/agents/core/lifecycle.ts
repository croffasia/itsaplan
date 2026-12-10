// Tells an extension of the api when an agent is created, changed or deleted, so it can keep
// a copy of the agent elsewhere, such as a bot account on a chat server. A listener that
// throws is logged and does not fail the request. A self-hosted instance has none.

// 'deleting' comes before the agent's rows are removed, so a listener can still read what it
// keeps about the agent.
export type AgentChange =
  | { type: 'saved'; agentId: number; teamId: number }
  | { type: 'deleting'; agentId: number; teamId: number };

type AgentListener = (change: AgentChange) => Promise<void>;

const listeners: AgentListener[] = [];

// Returns the call that removes the listener.
export function onAgentChange(listener: AgentListener): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
}

export async function emitAgentChange(change: AgentChange): Promise<void> {
  for (const listener of listeners) {
    try {
      await listener(change);
    } catch (error) {
      console.error('[agents] a listener of an agent change failed:', error);
    }
  }
}
