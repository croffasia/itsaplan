// The `limit` groups with the most issues, kept in their own order (a status in its board
// column's place), and the groups left out. Groups of equal size keep their order.
export function largestGroups<T extends { count: number }>(groups: T[], limit: number) {
  if (groups.length <= limit) return { shown: groups, rest: [] as T[] };
  const kept = new Set([...groups].sort((a, b) => b.count - a.count).slice(0, limit));
  return {
    shown: groups.filter((group) => kept.has(group)),
    rest: groups.filter((group) => !kept.has(group)),
  };
}
