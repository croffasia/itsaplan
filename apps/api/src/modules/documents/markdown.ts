import { markdownToDocumentJson } from '@repo/editor/markdown';
import { JSDOM } from 'jsdom';

// jsdom runs no scripts and fetches nothing unless asked to.
const { window } = new JSDOM('');

// The editor JSON of a page written as Markdown, as the web editor reads it.
export function documentJsonOf(markdown: string): Record<string, unknown> {
  return markdownToDocumentJson(markdown, window);
}
