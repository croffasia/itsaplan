import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { notionReadPage } from '../read-page';

const fetchSpy = spyOn(globalThis, 'fetch');
const pageId = '1a2b3c4d5e6f7081920a1b2c3d4e5f60';
const markdown = `${'x'.repeat(59_000)}\n${'y'.repeat(5_000)}`;

// The tool asks for the page and then for its markdown, in that order.
function serve(body: string) {
  fetchSpy.mockResolvedValueOnce(Response.json({ url: 'https://notion.so/p', properties: {} }));
  fetchSpy.mockResolvedValueOnce(Response.json({ markdown: body, truncated: false }));
}

describe('notion read page', () => {
  afterEach(() => fetchSpy.mockClear());
  afterAll(() => fetchSpy.mockRestore());

  it('reads a body past the cap in parts', async () => {
    serve(markdown);
    const first = (await notionReadPage.execute({ token: 't' }, { pageId })) as {
      content: string;
      truncated: boolean;
      nextOffset?: number;
    };
    expect(first.content).toBe('x'.repeat(59_000));
    expect(first.truncated).toBe(true);
    expect(first.nextOffset).toBe(59_000);

    serve(markdown);
    const second = (await notionReadPage.execute(
      { token: 't' },
      { pageId, offset: first.nextOffset },
    )) as { content: string; truncated: boolean; nextOffset?: number };
    expect(first.content + second.content).toBe(markdown);
    expect(second.truncated).toBe(false);
    expect(second.nextOffset).toBeUndefined();
  });

  it('returns a short body whole, without an offset to read on', async () => {
    serve('# Title\n\nBody');
    const result = await notionReadPage.execute({ token: 't' }, { pageId });
    expect(result).toMatchObject({ content: '# Title\n\nBody', truncated: false });
    expect(result).not.toHaveProperty('nextOffset');
  });
});
