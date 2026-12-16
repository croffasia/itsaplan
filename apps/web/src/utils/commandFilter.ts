// Server results come filtered and ranked, so their command values carry one of these
// prefixes and their list index. substringFilter recognises the prefix
// and keeps them all visible in server order, bypassing the client-side match it
// applies to the static action items. cmdk trims an item's value, so the prefix
// cannot rely on surrounding whitespace to keep it apart from a command value; the
// colon does that instead, since a command id never contains one.
export const ISSUE_PREFIX = 'issue-hit:';
export const DOCUMENT_PREFIX = 'document-hit:';
export const INITIATIVE_PREFIX = 'initiative-hit:';
export const OTHER_ISSUE_PREFIX = 'other-issue-hit:';

// cmdk moves each group to its best score, and the results arrive one request at a
// time. A fixed score per kind, below any matching command, keeps the groups in this
// order whatever answers first: the open project's issues, its documents, the
// initiatives, then the other projects' issues.
const RESULT_SCORES: [string, number][] = [
  [ISSUE_PREFIX, 0.9],
  [DOCUMENT_PREFIX, 0.8],
  [INITIATIVE_PREFIX, 0.7],
  [OTHER_ISSUE_PREFIX, 0.6],
];

// Match/rank the static action items. cmdk's default scorer is a fuzzy
// subsequence match; this requires the typed text to appear as a substring. The
// score is the number of occurrences of the query in the value, with a fractional
// tiebreak (< 1) favouring an earlier hit. Server-provided items always show, ordered
// by their kind and then their list index.
export function substringFilter(value: string, search: string): number {
  const result = RESULT_SCORES.find(([prefix]) => value.startsWith(prefix));
  if (result) {
    const index = Number(value.slice(result[0].length)) || 0;
    return result[1] - index / 1e6;
  }
  // cmdk calls this at item registration with the current (on open: empty)
  // search. An empty needle has length 0, which would make the count loop below
  // never advance — bail early. cmdk ignores the score for an empty search
  // anyway (all items show).
  if (!search) return 0;
  const haystack = value.toLowerCase();
  const needle = search.toLowerCase();
  const first = haystack.indexOf(needle);
  if (first === -1) return 0;
  let count = 0;
  for (let i = first; i !== -1; i = haystack.indexOf(needle, i + needle.length)) count++;
  return count + (1 - first / (haystack.length + 1)) * 0.001;
}
