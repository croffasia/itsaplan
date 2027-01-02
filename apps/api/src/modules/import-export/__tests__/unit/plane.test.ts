import { describe, expect, it } from 'bun:test';
import type { pinnedFetch } from '#shared/net';
import { testPlaneConnection, testPlaneStatesPreview } from '../../service';

const base = 'https://plane.example.test';
const root = `${base}/api/v1/workspaces/acme/projects/`;

describe('Plane import preview', () => {
  it('offers projects and states past the first page, following only Plane’s encoded cursor', async () => {
    const urls: string[] = [];
    const fetch: typeof pinnedFetch = async (url, init) => {
      urls.push(url);
      expect(init?.headers).toEqual({ 'X-Api-Key': 'key' });
      const second = url.includes('?');
      const id = second ? '2' : '1';
      return Response.json({
        results: [{ id, name: id, identifier: id, group: 'cancelled' }],
        next_page_results: !second,
        next_cursor: '100:1:0&sort=x',
        next: 'https://other.example.test/',
      });
    };

    expect(await testPlaneConnection(base, 'acme', ' key ', fetch)).toEqual({
      projects: [
        { id: '1', name: '1', identifier: '1' },
        { id: '2', name: '2', identifier: '2' },
      ],
    });
    expect(await testPlaneStatesPreview(base, 'acme', ' key ', '2', fetch)).toEqual({
      states: [
        { id: '1', name: '1', category: 'canceled' },
        { id: '2', name: '2', category: 'canceled' },
      ],
    });
    const query = '?cursor=100%3A1%3A0%26sort%3Dx';
    expect(urls).toEqual([root, root + query, root + '2/states/', root + '2/states/' + query]);
  });

  it('rejects a partial list when a later page fails or repeats the cursor', async () => {
    const page = { results: [], next_page_results: true, next_cursor: 'same' };
    for (const next of [Response.json(page), new Response(null, { status: 403 })]) {
      const responses = [Response.json(page), next];
      const result = testPlaneConnection(base, 'acme', 'key', async () => responses.shift()!);
      await expect(result).rejects.toThrow(next.status === 403 ? 'rejected' : 'cursor');
    }
  });
});
