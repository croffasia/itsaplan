import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '../../../types';
import * as time from '../../time';

const file = (body: string, type: string, sized = true) =>
  new Response(body, {
    headers: { 'content-type': type, ...(sized ? { 'content-length': String(body.length) } : {}) },
  });
const pinnedFetch = mock(async (_url: string) => file('png-bytes', 'image/png'));
mock.module('@repo/net', () => ({ pinnedFetch, UrlNotAllowedError }));

const { getTool } = await import('../../../registry');
const { littleText, plainText } = await import('../text');
const { verifyLinkedin } = await import('../verify');

const POST = 'urn:li:share:100';
const POST_PATH = 'https://api.linkedin.com/rest/posts/urn%3Ali%3Ashare%3A100';
const ME = { sub: 'abc' };
const AUTHOR = 'urn:li:person:abc';
const UPLOAD = 'https://www.linkedin.com/dms-uploads/1';
const COMMENT = 'urn:li:comment:(urn:li:activity:101,7)';
const COMMENT_KEY = 'urn%3Ali%3Acomment%3A%28urn%3Ali%3Aactivity%3A101%2C7%29';
const THREAD = 'https://api.linkedin.com/rest/socialActions';
const PAGE = 'urn:li:organization:55';
const PAGE_KEY = 'urn%3Ali%3Aorganization%3A55';
const credential = { accessToken: 'li-token' };
const pageCredential = { ...credential, pageId: '55' };
const fetchSpy = spyOn(globalThis, 'fetch');
const sleepSpy = spyOn(time, 'sleep').mockResolvedValue();

interface Call {
  method: string;
  url: string;
  headers: Headers;
  body: string;
}
let calls: Call[] = [];
const json = (call: Call | undefined) => JSON.parse(call!.body);

const created = () => new Response(null, { status: 201, headers: { 'x-restli-id': POST } });
const noContent = () => new Response(null, { status: 204 });
const uploaded = (etag = 'part') => new Response(null, { status: 201, headers: { etag } });
const image = (id: string) => ({ value: { uploadUrl: UPLOAD, image: `urn:li:image:${id}` } });

function answer(...answers: (object | Response)[]) {
  const queue = [...answers];
  fetchSpy.mockImplementation((async (input: string | URL, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? 'GET',
      url: String(input),
      headers: new Headers(init.headers),
      body: init.body ? await new Response(init.body).text() : '',
    });
    const next = queue.shift();
    if (!next) throw new Error('Unexpected request');
    return next instanceof Response ? next : Response.json(next);
  }) as typeof fetch);
}

// Runs a tool as the runtime does: the input goes through its schema first.
async function run(key: string, input: Record<string, unknown>, as: ToolConfig = credential) {
  const { tool } = getTool(key)!;
  return tool.execute(as, tool.inputSchema.parse(input) as Record<string, unknown>);
}

const accepts = (key: string, input: Record<string, unknown>) =>
  getTool(key)!.tool.inputSchema.safeParse(input).success;

describe('linkedin', () => {
  beforeEach(() => {
    calls = [];
    fetchSpy.mockReset();
    pinnedFetch.mockReset();
    pinnedFetch.mockImplementation(async () => file('png-bytes', 'image/png'));
  });
  afterAll(() => {
    fetchSpy.mockRestore();
    sleepSpy.mockRestore();
  });

  it('names an effect for every tool that changes something', () => {
    const { tools } = getTool('linkedin_publish_post')!.integration;
    const changing = tools.filter((t) => /_(publish|update|delete|add)_/.test(t.key));
    expect(changing).toHaveLength(7);
    expect(changing.filter((t) => !t.effect)).toEqual([]);
  });

  it('takes only the forms of ids LinkedIn uses', () => {
    const tools: [string, string, string, Record<string, unknown>?][] = [
      ['linkedin_update_post', 'postId', POST, { text: 'hi' }],
      ['linkedin_delete_post', 'postId', POST],
      ['linkedin_add_comment', 'postId', 'urn:li:activity:1', { text: 'hi' }],
      ['linkedin_add_comment', 'replyTo', COMMENT, { postId: POST, text: 'hi' }],
      ['linkedin_delete_comment', 'postId', POST, { commentId: COMMENT }],
      ['linkedin_delete_comment', 'commentId', COMMENT, { postId: POST }],
      ['linkedin_list_comments', 'postId', POST],
      ['linkedin_list_comments', 'repliesTo', COMMENT, { postId: POST }],
      ['linkedin_get_post', 'postId', POST],
    ];
    for (const [key, field, id, rest] of tools) {
      expect({ key, ok: accepts(key, { ...rest, [field]: id }) }).toEqual({ key, ok: true });
      for (const value of ['..', `${id}/comments`, `${id}?actor=1`, `${id}\n`, '']) {
        expect({ key, value, ok: accepts(key, { ...rest, [field]: value }) }).toEqual({
          key,
          value,
          ok: false,
        });
      }
    }
  });

  it('publishes text as the member the token belongs to', async () => {
    answer(ME, created());
    const text = 'Plan (v2) by @team: a_b #release #1 C# {x}';
    expect(await run('linkedin_publish_post', { text })).toEqual({
      id: POST,
      url: `https://www.linkedin.com/feed/update/${POST}/`,
    });
    const post = calls[1]!;
    expect(post.url).toBe('https://api.linkedin.com/rest/posts');
    expect(post.headers.get('authorization')).toBe('Bearer li-token');
    expect(post.headers.get('linkedin-version')).toMatch(/^\d{6}$/);
    expect(json(post)).toMatchObject({
      author: AUTHOR,
      commentary: String.raw`Plan \(v2\) by \@team: a\_b #release #1 C\# \{x\}`,
      lifecycleState: 'PUBLISHED',
    });
    expect(json(post).content).toBeUndefined();
  });

  it('attaches a link preview, one image or several', async () => {
    const link = { url: 'https://example.com', title: 'Example' };
    answer(ME, image('a'), uploaded(), created());
    await run('linkedin_publish_post', {
      text: 'hi',
      link: { ...link, imageUrl: 'https://cdn.example.com/a.png' },
    });
    expect(calls[2]).toMatchObject({ method: 'PUT', url: UPLOAD, body: 'png-bytes' });
    expect(calls[2]!.headers.get('authorization')).toBe('Bearer li-token');
    expect(json(calls[3]).content).toEqual({
      article: { source: link.url, title: link.title, thumbnail: 'urn:li:image:a' },
    });

    const one = { url: 'https://cdn.example.com/a.png', altText: 'A chart' };
    calls = [];
    answer(ME, image('a'), uploaded(), created());
    await run('linkedin_publish_post', { text: 'hi', images: [one] });
    expect(json(calls.at(-1)).content).toEqual({
      media: { id: 'urn:li:image:a', altText: 'A chart' },
    });

    calls = [];
    answer(ME, image('a'), uploaded(), image('b'), uploaded(), created());
    await run('linkedin_publish_post', { text: 'hi', images: [one, { url: one.url }] });
    expect(json(calls.at(-1)).content).toEqual({
      multiImage: {
        images: [{ id: 'urn:li:image:a', altText: 'A chart' }, { id: 'urn:li:image:b' }],
      },
    });

    calls = [];
    await expect(run('linkedin_publish_post', { text: 'hi', link, images: [one] })).rejects.toThrow(
      'either a link preview or images',
    );
    expect(calls).toEqual([]);
  });

  it('refuses a file LinkedIn does not take before anything is published', async () => {
    const images = [{ url: 'https://cdn.example.com/a' }];
    for (const [res, message] of [
      [file('<html>', 'text/html'), 'is not a JPG, PNG or GIF image'],
      [file('', 'image/png'), 'is empty'],
      [
        new Response('x', {
          headers: { 'content-type': 'image/png', 'content-length': String(21 * 1024 * 1024) },
        }),
        'is larger than 20 MB',
      ],
    ] as const) {
      calls = [];
      answer(ME);
      pinnedFetch.mockResolvedValueOnce(res);
      await expect(run('linkedin_publish_post', { text: 'hi', images })).rejects.toThrow(message);
      expect(calls).toHaveLength(1);
    }
  });

  it('counts a document that comes without its size', async () => {
    pinnedFetch.mockImplementation(async () => file('pdf-bytes', 'application/pdf', false));
    answer(
      ME,
      { value: { uploadUrl: UPLOAD, document: 'urn:li:document:d' } },
      uploaded(),
      created(),
    );
    await run('linkedin_publish_document', {
      text: 'hi',
      documentUrl: 'https://cdn.example.com/a.pdf',
      title: 'Guide',
    });
    expect(pinnedFetch).toHaveBeenCalledTimes(2);
    expect(calls[2]!.headers.get('content-length')).toBe('9');
    expect(calls[2]!.body).toBe('pdf-bytes');
    expect(json(calls[3]).content).toEqual({ media: { id: 'urn:li:document:d', title: 'Guide' } });
  });

  it('uploads a video in parts and sends a failed part again', async () => {
    pinnedFetch.mockImplementation(async () => file('0123456789', 'video/mp4'));
    const part = (n: number, firstByte: number, lastByte: number) => ({
      uploadUrl: `${UPLOAD}/${n}`,
      firstByte,
      lastByte,
    });
    answer(
      ME,
      {
        value: {
          video: 'urn:li:video:v',
          uploadToken: 't',
          uploadInstructions: [part(1, 0, 5), part(2, 6, 9)],
        },
      },
      uploaded('e1'),
      new Response('busy', { status: 503 }),
      uploaded('e2'),
      new Response(null),
      created(),
    );
    await run('linkedin_publish_video', {
      text: 'hi',
      videoUrl: 'https://cdn.example.com/a.mp4',
      title: 'Demo',
    });
    expect(json(calls[1]).initializeUploadRequest).toMatchObject({
      owner: AUTHOR,
      fileSizeBytes: 10,
    });
    expect(calls.slice(2, 5).map((c) => [c.url, c.body])).toEqual([
      [`${UPLOAD}/1`, '012345'],
      [`${UPLOAD}/2`, '6789'],
      [`${UPLOAD}/2`, '6789'],
    ]);
    expect(calls[2]!.headers.has('authorization')).toBe(false);
    expect(json(calls[5]).finalizeUploadRequest).toEqual({
      video: 'urn:li:video:v',
      uploadToken: 't',
      uploadedPartIds: ['e1', 'e2'],
    });
    expect(json(calls[6]).content).toEqual({ media: { id: 'urn:li:video:v', title: 'Demo' } });
  });

  // The source sends what it has and then breaks, as a server does with a reader that waits.
  const broken = (start: string) =>
    new Response(
      new ReadableStream({
        pull(controller) {
          if (!start) return controller.error(new Error('aborted'));
          controller.enqueue(new TextEncoder().encode(start));
          start = '';
        },
      }),
      { headers: { 'content-type': 'video/mp4', 'content-length': '10' } },
    );
  const publishVideo = () => {
    answer(
      ME,
      {
        value: {
          video: 'urn:li:video:v',
          uploadToken: 't',
          uploadInstructions: [
            { uploadUrl: UPLOAD, firstByte: 0, lastByte: 5 },
            { uploadUrl: UPLOAD, firstByte: 6, lastByte: 9 },
          ],
        },
      },
      uploaded(),
      uploaded(),
      new Response(null),
      created(),
    );
    const videoUrl = 'https://cdn.example.com/a.mp4';
    return run('linkedin_publish_video', { text: 'hi', videoUrl, title: 'Demo' });
  };

  it.each([
    ['the rest', () => new Response('789', { status: 206 })],
    ['the whole file', () => file('0123456789', 'video/mp4')],
  ])('goes on with a video whose source broke, given %s', async (_, reopened) => {
    pinnedFetch.mockResolvedValueOnce(broken('0123456')).mockResolvedValueOnce(reopened());
    await publishVideo();
    expect(calls.slice(2, 4).map((c) => c.body)).toEqual(['012345', '6789']);
    expect(pinnedFetch.mock.calls[1]).toMatchObject([
      'https://cdn.example.com/a.mp4',
      { headers: { range: 'bytes=7-' } },
    ]);
  });

  it('gives up on a video whose source breaks again', async () => {
    pinnedFetch.mockResolvedValueOnce(broken('0123456')).mockResolvedValueOnce(broken(''));
    await expect(publishVideo()).rejects.toThrow('aborted');
    expect(pinnedFetch).toHaveBeenCalledTimes(2);
    expect(calls).toHaveLength(3);
  });

  it('gives all images of a post one time limit', async () => {
    const timeout = spyOn(AbortSignal, 'timeout');
    answer(ME, image('a'), uploaded(), image('b'), uploaded(), created());
    const images = ['a', 'b'].map((name) => ({ url: `https://cdn.example.com/${name}.png` }));
    await run('linkedin_publish_post', { text: 'hi', images });
    expect(timeout).toHaveBeenCalledTimes(1);
    timeout.mockRestore();
  });

  it('edits and deletes a post', async () => {
    answer(noContent(), noContent());
    await run('linkedin_update_post', { postId: POST, text: 'New (text)' });
    expect(calls[0]).toMatchObject({ method: 'POST', url: POST_PATH });
    expect(calls[0]!.headers.get('x-restli-method')).toBe('PARTIAL_UPDATE');
    expect(json(calls[0])).toEqual({
      patch: { $set: { commentary: String.raw`New \(text\)` } },
    });
    expect(await run('linkedin_delete_post', { postId: POST })).toEqual({ deleted: true });
    expect(calls[1]).toMatchObject({ method: 'DELETE', url: POST_PATH });
  });

  it('comments on a post, replies and deletes the comment', async () => {
    answer({ commentUrn: COMMENT }, { commentUrn: COMMENT }, noContent());
    const comment = { postId: POST, text: 'Link (here)' };
    expect(await run('linkedin_add_comment', comment, pageCredential)).toEqual({ id: COMMENT });
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `${THREAD}/urn%3Ali%3Ashare%3A100/comments`,
    });
    expect(json(calls[0])).toEqual({
      actor: PAGE,
      object: POST,
      message: { text: 'Link (here)' },
    });

    const reply = { postId: POST, replyTo: COMMENT, text: 'Thanks' };
    await run('linkedin_add_comment', reply, pageCredential);
    expect(calls[1]!.url).toBe(`${THREAD}/${COMMENT_KEY}/comments`);
    expect(json(calls[1])).toMatchObject({ object: POST, parentComment: COMMENT });

    await run('linkedin_delete_comment', { postId: POST, commentId: COMMENT }, pageCredential);
    expect(calls[2]).toMatchObject({
      method: 'DELETE',
      url: `${THREAD}/urn%3Ali%3Ashare%3A100/comments/7?actor=${PAGE_KEY}`,
    });
  });

  it('publishes as the company Page of the credential', async () => {
    answer(image('a'), uploaded(), created());
    const images = [{ url: 'https://cdn.example.com/a.png' }];
    await run('linkedin_publish_post', { text: 'hi', images }, pageCredential);
    expect(json(calls[0]).initializeUploadRequest.owner).toBe(PAGE);
    expect(json(calls[2]).author).toBe(PAGE);
  });

  it('lists the posts of a Page with their text as people see it', async () => {
    const post = {
      id: POST,
      commentary: String.raw`Plan \(v2\) by @[Acme](urn:li:organization:1) {hashtag|\#|news} a\_b`,
      lifecycleState: 'PUBLISHED',
      publishedAt: Date.UTC(2026, 11, 1),
      lifecycleStateInfo: { isEditedByAuthor: false },
    };
    answer({ elements: [post] }, { elements: [post] }, post);
    const listed = {
      id: POST,
      url: `https://www.linkedin.com/feed/update/${POST}/`,
      text: 'Plan (v2) by Acme #news a_b',
      state: 'PUBLISHED',
      publishedAt: '2026-12-01T00:00:00.000Z',
      isEdited: false,
    };
    expect(await run('linkedin_list_posts', { limit: 1, start: 3 }, pageCredential)).toEqual({
      posts: [listed],
      nextStart: 4,
    });
    expect(calls[0]!.url).toBe(
      `https://api.linkedin.com/rest/posts?q=author&author=${PAGE_KEY}&sortBy=CREATED&start=3&count=1`,
    );
    expect(calls[0]!.headers.get('x-restli-method')).toBe('FINDER');
    expect(await run('linkedin_list_posts', {}, pageCredential)).toMatchObject({ nextStart: null });
    expect(await run('linkedin_get_post', { postId: POST }, pageCredential)).toEqual(listed);
    expect(calls[2]!.url).toBe(`${POST_PATH}?viewContext=AUTHOR`);
  });

  it('reads back the text it has written', () => {
    const text = String.raw`Plan (v2) by @team: a_b #release C# {x} \ | <b> [y] *z* ~`;
    expect(plainText(littleText(text))).toBe(text);
  });

  it('lists comments on a post and the replies to a comment', async () => {
    const comment = {
      commentUrn: COMMENT,
      actor: PAGE,
      message: { text: 'Thanks' },
      created: { time: Date.UTC(2026, 11, 1) },
      likesSummary: { aggregatedTotalLikes: 2 },
    };
    answer({ elements: [comment, { ...comment, actor: AUTHOR }] }, {});
    expect(await run('linkedin_list_comments', { postId: POST }, pageCredential)).toEqual({
      comments: [
        {
          id: COMMENT,
          authorId: PAGE,
          isYours: true,
          text: 'Thanks',
          createdAt: '2026-12-01T00:00:00.000Z',
          likes: 2,
          replies: 0,
        },
        expect.objectContaining({ authorId: AUTHOR, isYours: false }),
      ],
      nextStart: null,
    });
    await run('linkedin_list_comments', { postId: POST, repliesTo: COMMENT }, pageCredential);
    expect(calls[1]!.url).toBe(`${THREAD}/${COMMENT_KEY}/comments?start=0&count=25`);
  });

  it('takes a 404 for a post without comments, and no other refusal', async () => {
    answer(
      Response.json({ message: 'Not Found' }, { status: 404 }),
      Response.json({ message: 'Denied' }, { status: 403 }),
    );
    const list = () => run('linkedin_list_comments', { postId: POST }, pageCredential);
    expect(await list()).toEqual({ comments: [], nextStart: null });
    await expect(list()).rejects.toThrow('LinkedIn API error (403): Denied.');
  });

  it('leaves a # inside a word or a link out of the hashtags', () => {
    expect(littleText('#a (#b) x.dev/guide#install x.dev/#top a#b C#8')).toBe(
      String.raw`#a \(#b\) x.dev/guide\#install x.dev/\#top a\#b C\#8`,
    );
  });

  it('reports the statistics of a Page by day', async () => {
    const timeRange = { start: Date.UTC(2026, 11, 1), end: Date.UTC(2026, 11, 2) };
    const days = { since: '2026-12-01', until: '2026-12-01' };
    const interval = `timeIntervals=(timeRange:(start:${timeRange.start},end:${timeRange.end}),timeGranularityType:DAY)`;
    answer(
      {
        elements: [
          { timeRange, totalShareStatistics: { impressionCount: 9, uniqueImpressionsCounts: 5 } },
        ],
      },
      { elements: [{ timeRange, followerGains: { organicFollowerGain: 3, paidFollowerGain: 1 } }] },
      { firstDegreeSize: 120 },
      {
        elements: [
          { timeRange, totalPageStatistics: { views: { allPageViews: { pageViews: 4 } } } },
        ],
      },
    );
    expect(
      await run('linkedin_page_insights', { report: 'posts', ...days }, pageCredential),
    ).toEqual({
      periods: [
        {
          from: '2026-12-01',
          impressions: 9,
          uniqueImpressions: 5,
          clicks: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          engagement: 0,
        },
      ],
    });
    expect(calls[0]!.url).toBe(
      `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${PAGE_KEY}&${interval}`,
    );
    expect(
      await run('linkedin_page_insights', { report: 'followers', ...days }, pageCredential),
    ).toEqual({ followers: 120, periods: [{ from: '2026-12-01', organicGain: 3, paidGain: 1 }] });
    expect(
      await run(
        'linkedin_page_insights',
        { report: 'visits', since: '2026-12-01', period: 'month' },
        pageCredential,
      ),
    ).toEqual({ periods: [{ from: '2026-12-01', pageViews: 4 }] });
    expect(calls[3]!.url).toEndWith(
      `organizationPageStatistics?q=organization&organization=${PAGE_KEY}&timeIntervals=(timeRange:(start:${timeRange.start}),timeGranularityType:MONTH)`,
    );
  });

  it('reports the statistics of posts, with zeros for one nobody has seen', async () => {
    const ugc = 'urn:li:ugcPost:200';
    answer(
      { elements: [] },
      { elements: [{ ugcPost: ugc, totalShareStatistics: { likeCount: 4 } }] },
    );
    const { posts } = (await run(
      'linkedin_post_insights',
      { postIds: [ugc, POST] },
      pageCredential,
    )) as { posts: object[] };
    expect(posts).toEqual([
      expect.objectContaining({ id: ugc, likes: 4 }),
      expect.objectContaining({ id: POST, likes: 0, impressions: 0 }),
    ]);
    expect(calls[0]!.url).toEndWith(`${PAGE_KEY}&shares=List(urn%3Ali%3Ashare%3A100)`);
    expect(calls[1]!.url).toEndWith(`${PAGE_KEY}&ugcPosts=List(urn%3Ali%3AugcPost%3A200)`);
  });

  it('says that comments, reading and statistics need a Page before it asks LinkedIn', async () => {
    answer();
    for (const [key, input] of [
      ['linkedin_list_posts', {}],
      ['linkedin_get_post', { postId: POST }],
      ['linkedin_list_comments', { postId: POST }],
      ['linkedin_add_comment', { postId: POST, text: 'hi' }],
      ['linkedin_delete_comment', { postId: POST, commentId: COMMENT }],
      ['linkedin_page_insights', { report: 'posts', since: '2026-12-01' }],
      ['linkedin_post_insights', { postIds: [POST] }],
    ] as const) {
      await expect(run(key, input)).rejects.toThrow('fill in the Page ID');
    }
    expect(calls).toEqual([]);
  });

  // An approved call is replayed from its stored arguments without the schema.
  it('keeps an unchecked id inside its path segment', async () => {
    answer(noContent());
    await getTool('linkedin_delete_post')!.tool.execute(credential, { postId: `${POST}/../x?a=b` });
    expect(new URL(calls[0]!.url).pathname).toBe(
      '/rest/posts/urn%3Ali%3Ashare%3A100%2F..%2Fx%3Fa%3Db',
    );
  });

  it('says what to do about a dead token', async () => {
    answer(Response.json({ message: 'Expired access token.', status: 401 }, { status: 401 }));
    await expect(run('linkedin_publish_post', { text: 'hi' })).rejects.toThrow(
      'LinkedIn API error (401): Expired access token. A LinkedIn token works for 60 days.',
    );
  });

  it('checks a credential', async () => {
    const check = (body: object, status = 200, as: ToolConfig = credential) => {
      answer(Response.json(body, { status }));
      return verifyLinkedin(as, new AbortController().signal);
    };
    expect(await check(ME)).toBe('valid');
    expect(await check({ message: 'Invalid access token' }, 401)).toBe('rejected');
    expect(await check({ message: 'Not enough permissions' }, 403)).toBe('rejected');
    expect(await check({ message: 'Down' }, 500)).toBe('unavailable');

    calls = [];
    expect(await check({ id: 55 }, 200, pageCredential)).toBe('valid');
    expect(calls[0]!.url).toBe('https://api.linkedin.com/rest/organizations/55');
    expect(await check({ message: 'Not an admin' }, 403, pageCredential)).toBe('rejected');
    expect(await check({ id: 55 }, 200, { ...credential, pageId: 'acme' })).toBe('rejected');
  });
});
