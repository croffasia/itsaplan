// The marks hold what people folded and opened by hand: a sub-group's key when folded, and the
// key with this prefix when opened while empty.
const OPENED = 'open:';

// An empty sub-group is folded until someone opens it, one with issues is open until someone
// folds it.
export const isSubgroupFolded = (marks: Set<string>, key: string, count: number): boolean =>
  marks.has(key) || (count === 0 && !marks.has(OPENED + key));

// Changes `marks` in place.
export function toggleSubgroup(marks: Set<string>, key: string, count: number): void {
  const folded = isSubgroupFolded(marks, key, count);
  marks.delete(key);
  marks.delete(OPENED + key);
  if (folded && count === 0) marks.add(OPENED + key);
  if (!folded && count > 0) marks.add(key);
}
