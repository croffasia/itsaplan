// The api refuses a longer title.
export const ISSUE_TITLE_MAX = 500;

// A title made from a text too long to be one. Cut by character, so an emoji stays whole.
export function shortIssueTitle(text: string): string {
  return Array.from(text).slice(0, 120).join('');
}
