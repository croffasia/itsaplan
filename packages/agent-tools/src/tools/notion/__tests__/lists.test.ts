import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { notionReadComments } from '../read-comments';
import { notionSearch } from '../search';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { token: 'secret' };

describe('notion lists', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('pages a search', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ results: [], has_more: true, next_cursor: 'c1' }),
    );
    fetchSpy.mockResolvedValueOnce(
      Response.json({ results: [], has_more: false, next_cursor: null }),
    );
    expect(await notionSearch.execute(credential, {})).toEqual({ results: [], nextCursor: 'c1' });
    expect(await notionSearch.execute(credential, { cursor: 'c1' })).toEqual({
      results: [],
      nextCursor: null,
    });
    const init = fetchSpy.mock.calls[1]![1] as RequestInit;
    expect(JSON.parse(String(init.body)).start_cursor).toBe('c1');
  });

  it('says when a page has more comments than it returned', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ results: [], has_more: true }));
    expect(
      await notionReadComments.execute(credential, {
        pageId: '0123456789abcdef0123456789abcdef',
      }),
    ).toEqual({ comments: [], hasMore: true });
  });
});
