import type { Command } from './commands';

// Server results come filtered and ranked, so their command values carry one of these
// prefixes and their list index. commandFilter recognises the prefix
// and keeps them all visible in server order, bypassing the client-side match it
// applies to the static action items. cmdk trims an item's value, so the prefix
// cannot rely on surrounding whitespace to keep it apart from a command value; the
// colon does that instead, since a command id never contains one.
export const ISSUE_PREFIX = 'issue-hit:';
export const DOCUMENT_PREFIX = 'document-hit:';
export const INITIATIVE_PREFIX = 'initiative-hit:';
export const OTHER_ISSUE_PREFIX = 'other-issue-hit:';

// A fixed score per kind, below any command that matches by words: the open project's
// issues, its documents, the initiatives, then the other projects' issues. cmdk uses the
// score to order the items of a group. The groups stay in the order they are rendered.
const RESULT_SCORES: [string, number][] = [
  [ISSUE_PREFIX, 0.9],
  [DOCUMENT_PREFIX, 0.8],
  [INITIATIVE_PREFIX, 0.7],
  [OTHER_ISSUE_PREFIX, 0.6],
];
// Below every server result: a command found only by letters in order is a guess.
const LETTERS_SCORE = 0.5;

// Ignores case, accents and punctuation, in any script.
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\p{P}\p{Cf}\s]+/gu, ' ')
    .trim();
}

// Whether the letters of the term appear in order in the label, each run of them from the
// start of a word: "gm" and "usr" match "god mode users", "oms" does not. cmdk's default
// scorer lets a run start inside a word, so ordinary words match unrelated commands.
function matchesLetters(label: string, term: string): boolean {
  const matched = new Set([0]);
  for (const word of label.split(' ')) {
    for (let count of [...matched]) {
      if (word[0] !== term[count]) continue;
      for (const letter of word) if (letter === term[count]) matched.add(++count);
    }
  }
  return matched.has(term.length);
}

// Match/rank the static action items. The value holds the id, the label and the extra
// keywords; the first of `keywords` is the label alone, which ranks above the rest.
// Server-provided items always show, ordered by their kind and then their list index.
export function commandFilter(value: string, search: string, keywords?: string[]): number {
  const result = RESULT_SCORES.find(([prefix]) => value.startsWith(prefix));
  if (result) {
    const index = Number(value.slice(result[0].length)) || 0;
    return result[1] - index / 1e6;
  }
  const query = normalize(search);
  if (!query) return 0;
  const label = normalize(keywords?.[0] ?? '');
  if (label === query) return 6;
  if (label.startsWith(query)) return 5;
  if (label.includes(query)) return 4;
  const terms = query.split(' ');
  if (terms.every((term) => label.includes(term))) return 3;
  const text = normalize(value);
  if (terms.every((term) => text.includes(term))) return 2;
  if (terms.every((term) => text.includes(term) || matchesLetters(label, term))) {
    return LETTERS_SCORE;
  }
  return 0;
}

// The value of a command row: its id, its label and its extra keywords.
export function commandValue(command: Command): string {
  return `${command.id} ${command.label} ${command.keywords ?? ''}`;
}

export function matchesOnlyLetters(command: Command, search: string): boolean {
  return commandFilter(commandValue(command), search, [command.label]) === LETTERS_SCORE;
}
