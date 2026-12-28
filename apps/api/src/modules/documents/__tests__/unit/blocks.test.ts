import { describe, it, expect } from 'bun:test';
import { expandDocumentBlocks } from '../../service';

const reader = { workspaceId: 1, teamId: null, projectId: null, documentId: 1, userId: null };

describe('expandDocumentBlocks', () => {
  // As long as a page may be. A scan that starts over from each opening tag takes over half a
  // second on it.
  it('takes linear time on a page of block tags that never close', async () => {
    const content = Array.from(
      { length: 5_000 },
      (_, i) => `<div data-document-block="a" data-ref="r${i}">`,
    ).join('');

    const started = performance.now();
    const page = await expandDocumentBlocks({ content, contentJson: null }, reader);

    expect(performance.now() - started).toBeLessThan(50);
    expect(page.content).toBe(content);
  });
});
