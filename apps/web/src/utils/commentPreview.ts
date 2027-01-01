import { MENTION_RE } from '@repo/editor';

// A comment body is markdown; the bubble shows it as one short run of plain text.
// Markup that carries no words (fences, bullets, emphasis marks, image tokens) is
// dropped; link text and mention handles are kept.

// Group 1 stays: a handle, and the marks inside a word, as in snake_case or 2*3. The rest of
// the emphasis marks go.
const KEPT_OR_MARKS = new RegExp(
  `(${MENTION_RE.source}|(?<=[\\p{L}\\p{N}])(?:_+|[*~])(?=[\\p{L}\\p{N}]))|[_*~]+`,
  'gu',
);

export function commentPreview(body: string): string {
  return body
    .replace(/```[^\n]*\n?|`/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:[-*+]|\d+\.|>|#{1,6})\s+/gm, '')
    .replace(KEPT_OR_MARKS, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
