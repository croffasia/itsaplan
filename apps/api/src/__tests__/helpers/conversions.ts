import { spyOn } from 'bun:test';
import * as markdown from '@repo/editor/markdown';

// Counts how often the api converts a text to editor JSON. The conversions still run.
export function countConversions() {
  const spy = spyOn(markdown, 'markdownToDocumentJson');
  return {
    of: (content: string) => spy.mock.calls.filter(([text]) => text === content).length,
    [Symbol.dispose]: () => spy.mockRestore(),
  };
}
