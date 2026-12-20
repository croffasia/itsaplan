// How many agents a new chat offers; the rest are in the composer's switcher.
const TOP = 3;

// The agents a new chat offers, in the order of the ranking. One the ranking does not name
// goes after the ranked ones. The agent the chat is with is always offered, so the title and
// the checked tile name the same agent: outside the top it takes the last place.
export function topChatAgents<T extends { id: number }>(
  agents: T[],
  ranking: number[],
  selectedId: number,
): T[] {
  const rank = (id: number) => {
    const at = ranking.indexOf(id);
    return at === -1 ? ranking.length : at;
  };
  const top = [...agents].sort((a, b) => rank(a.id) - rank(b.id)).slice(0, TOP);
  const selected = agents.find((agent) => agent.id === selectedId);
  if (!selected || top.includes(selected)) return top;
  return [...top.slice(0, TOP - 1), selected];
}
