import type { AgentPickItem } from '../components/ai-agents/AgentPickList';

// The heading of the group an item of the agent editor sits under.
export function pickGroupHeading(item: AgentPickItem): string {
  return [item.group, item.groupNote].filter(Boolean).join(' · ');
}

// What items group by. Two groups may share a heading, such as two accounts with one label,
// so a group's own key wins over its heading. Empty for an item outside a group.
export function pickGroupKey(item: AgentPickItem): string {
  if (!item.group) return '';
  return item.groupKey ?? pickGroupHeading(item);
}

// The items a "select all" may act on: those that are on or can be turned on.
export function choosableIds(items: AgentPickItem[], selected: number[]): number[] {
  return items.filter((item) => !item.blocked || selected.includes(item.id)).map((item) => item.id);
}
