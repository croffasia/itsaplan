import { afterAll, afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { ResponseTooLargeError, UrlNotAllowedError } from '@repo/net';

const pinnedFetch = mock(
  async (_url: string) => new Response('png-bytes', { headers: { 'content-type': 'image/png' } }),
);
mock.module('@repo/net', () => ({ pinnedFetch, ResponseTooLargeError, UrlNotAllowedError }));

const { getTool } = await import('../../../registry');
const { authorization } = await import('../client');
const { xPost } = await import('../post');
const { xSearch } = await import('../search');
const { xGetPost } = await import('../get-post');
const { verifyX } = await import('../verify');
const { xLike } = await import('../interactions');
const { xHomeTimeline } = await import('../timelines');

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = {
  apiKey: 'ck',
  apiKeySecret: 'cs',
  accessToken: 'at',
  accessTokenSecret: 'ats',
};

function calls() {
  return fetchSpy.mock.calls.map(([url, init]) => ({
    url: String(url),
    init: init as RequestInit & { headers: Record<string, string> },
  }));
}

describe('x', () => {
  beforeEach(() => pinnedFetch.mockClear());
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('is registered with four secret fields', () => {
    const integration = getTool('x_post')?.integration;
    expect(integration?.key).toBe('x');
    expect(integration?.credentialSchema.map((f) => [f.key, f.type])).toEqual([
      ['apiKey', 'secret'],
      ['apiKeySecret', 'secret'],
      ['accessToken', 'secret'],
      ['accessTokenSecret', 'secret'],
    ]);
  });

  // The worked example of X's "Creating a signature" guide.
  it('signs a request as the OAuth 1.0a guide does', () => {
    const header = authorization(
      {
        apiKey: 'xvz1evFS4wEEPTGEFPHBog',
        apiKeySecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
        accessToken: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
        accessTokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
      },
      'POST',
      'https://api.twitter.com/1.1/statuses/update.json',
      [
        ['status', 'Hello Ladies + Gentlemen, a signed OAuth request!'],
        ['include_entities', 'true'],
      ],
      { nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', timestamp: 1318622958 },
    );
    expect(header).toContain('oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"');
  });

  it('uploads each image, then posts a reply with their media ids', async () => {
    fetchSpy
      .mockResolvedValueOnce(Response.json({ data: { id: 'm1' } }))
      .mockResolvedValueOnce(
        Response.json({ data: { id: '42', text: 'Shipped' } }, { status: 201 }),
      );
    const result = await xPost.execute(credential, {
      text: 'Shipped',
      imageUrls: ['https://cdn.example.com/a.png'],
      replyToId: '7',
    });

    expect(pinnedFetch.mock.calls[0]?.[0]).toBe('https://cdn.example.com/a.png');
    const [upload, post] = calls();
    expect(upload?.url).toBe('https://api.x.com/2/media/upload');
    const form = upload?.init.body as FormData;
    expect(form.get('media_category')).toBe('tweet_image');
    expect(form.get('media')).toBeInstanceOf(Blob);
    expect(post?.url).toBe('https://api.x.com/2/tweets');
    expect(post?.init.headers.Authorization).toStartWith('OAuth oauth_consumer_key="ck"');
    expect(JSON.parse(String(post?.init.body))).toEqual({
      text: 'Shipped',
      media: { media_ids: ['m1'] },
      reply: { in_reply_to_tweet_id: '7' },
    });
    expect(result).toEqual({ id: '42', text: 'Shipped', url: 'https://x.com/i/status/42' });
  });

  it('encodes query values by RFC 3986 and sends start_time without milliseconds', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ meta: { result_count: 0 } }));
    const result = await xSearch.execute(credential, {
      query: 'from:me (a) b',
      startTime: '2026-11-25',
    });

    const url = new URL(calls()[0]!.url);
    expect(url.search).toContain('query=from%3Ame%20%28a%29%20b');
    expect(url.searchParams.get('start_time')).toBe('2026-11-25T00:00:00Z');
    expect(result).toEqual({ data: [], includes: null, meta: { result_count: 0 } });
  });

  it('fails with the detail X sends, also on a 200 with no data', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        errors: [{ title: 'Not Found Error', detail: 'Could not find post with id: [9].' }],
      }),
    );
    await expect(xGetPost.execute(credential, { postId: '9' })).rejects.toThrow(
      'X API error (200): Could not find post with id: [9].',
    );
  });

  it('likes as the account the credential acts as, and undoes the like', async () => {
    fetchSpy
      .mockResolvedValueOnce(Response.json({ data: { id: '5' } }))
      .mockResolvedValueOnce(Response.json({ data: { liked: true } }))
      .mockResolvedValueOnce(Response.json({ data: { id: '5' } }))
      .mockResolvedValueOnce(Response.json({ data: { liked: false } }));
    expect(await xLike.execute(credential, { postId: '42' })).toEqual({
      postId: '42',
      liked: true,
    });
    expect(await xLike.execute(credential, { postId: '42', undo: true })).toEqual({
      postId: '42',
      liked: false,
    });

    const [, like, , unlike] = calls();
    expect(like?.url).toBe('https://api.x.com/2/users/5/likes');
    expect(JSON.parse(String(like?.init.body))).toEqual({ tweet_id: '42' });
    expect([unlike?.init.method, unlike?.url]).toEqual([
      'DELETE',
      'https://api.x.com/2/users/5/likes/42',
    ]);
  });

  it('reads the home timeline of the own account without the left-out kinds', async () => {
    fetchSpy
      .mockResolvedValueOnce(Response.json({ data: { id: '5' } }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: '1', text: 'hi' }], meta: {} }));
    const result = await xHomeTimeline.execute(credential, { exclude: ['replies', 'retweets'] });

    const url = new URL(calls()[1]!.url);
    expect(url.pathname).toBe('/2/users/5/timelines/reverse_chronological');
    expect(url.searchParams.get('exclude')).toBe('replies,retweets');
    expect(result).toMatchObject({ data: [{ id: '1', text: 'hi' }] });
  });

  it('rejects a credential X answers 401 to', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ title: 'Unauthorized' }, { status: 401 }));
    expect(await verifyX(credential, AbortSignal.timeout(1000))).toBe('rejected');
    fetchSpy.mockResolvedValueOnce(Response.json({ data: { id: '1' } }));
    expect(await verifyX(credential, AbortSignal.timeout(1000))).toBe('valid');
  });
});
