import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { ResponseTooLargeError, UrlNotAllowedError } from '@repo/net';
import * as time from '../../time';

const pinnedFetch = mock(
  async (_url: string) => new Response('png-bytes', { headers: { 'content-type': 'image/png' } }),
);
const isClosedOwnFile = mock(async (_url: string) => false);
mock.module('@repo/net', () => ({
  isClosedOwnFile,
  pinnedFetch,
  ResponseTooLargeError,
  UrlNotAllowedError,
}));

const { getTool } = await import('../../../registry');
const { verifyFacebook } = await import('../verify');

const POST = '100_200';
const VIDEO = '300';
const CLIP = { videoUrl: 'https://cdn.example.com/a.mp4', description: 'Demo' };
const API = 'https://graph.facebook.com/v27.0';
const credential = { pageAccessToken: 'page-token' };
const fetchSpy = spyOn(globalThis, 'fetch');
const sleepSpy = spyOn(time, 'sleep').mockResolvedValue();

interface Call {
  method: string;
  address: string;
  params: Record<string, unknown>;
  headers: Headers;
}
let calls: Call[] = [];

// Answers each call in turn, and keeps its parameters wherever they were sent.
function answer(...answers: (object | Response)[]) {
  const queue = [...answers];
  fetchSpy.mockImplementation((async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(input);
    const params: Call['params'] = {};
    (init.body instanceof FormData ? init.body : url.searchParams).forEach(
      (value: unknown, key: string) => {
        params[key] = value;
      },
    );
    calls.push({
      method: init.method ?? 'GET',
      address: url.origin + url.pathname,
      params,
      headers: new Headers(init.headers),
    });
    const next = queue.shift();
    if (!next) throw new Error('Unexpected request');
    return next instanceof Response ? next : Response.json(next);
  }) as typeof fetch);
}

// Runs a tool as the runtime does: the input goes through its schema first.
async function run(key: string, input: Record<string, unknown> = {}) {
  const { tool } = getTool(key)!;
  return tool.execute(credential, tool.inputSchema.parse(input) as Record<string, unknown>);
}

const accepts = (key: string, input: Record<string, unknown>) =>
  getTool(key)!.tool.inputSchema.safeParse(input).success;

describe('facebook', () => {
  beforeEach(() => {
    calls = [];
    fetchSpy.mockReset();
    pinnedFetch.mockClear();
    sleepSpy.mockClear();
  });
  afterAll(() => {
    fetchSpy.mockRestore();
    sleepSpy.mockRestore();
  });

  it('names an effect for every tool that changes something', () => {
    const { tools } = getTool('facebook_get_page')!.integration;
    const changing = tools.filter((t) => /_(publish|update|delete|add|hide)_/.test(t.key));
    expect(changing).toHaveLength(9);
    expect(changing.filter((t) => !t.effect)).toEqual([]);
  });

  it('takes only the forms of ids Facebook uses', () => {
    const tools: [string, string, string, Record<string, unknown>?][] = [
      ['facebook_get_post', 'postId', POST],
      ['facebook_update_post', 'postId', POST, { message: 'hi' }],
      ['facebook_delete_post', 'postId', POST],
      ['facebook_post_insights', 'postId', POST],
      ['facebook_get_video', 'videoId', VIDEO],
      ['facebook_delete_video', 'videoId', VIDEO],
      ['facebook_video_insights', 'videoId', VIDEO],
      ['facebook_list_comments', 'objectId', POST],
      ['facebook_add_comment', 'objectId', POST, { message: 'hi' }],
      ['facebook_hide_comment', 'commentId', POST, { hide: true }],
      ['facebook_delete_comment', 'commentId', POST],
    ];
    for (const [key, field, id, rest] of tools) {
      expect({ key, ok: accepts(key, { ...rest, [field]: id }) }).toEqual({ key, ok: true });
      for (const value of ['me', '..', `${id}/likes`, `${id}?fields=access_token`, `${id}\n`, '']) {
        expect({ key, value, ok: accepts(key, { ...rest, [field]: value }) }).toEqual({
          key,
          value,
          ok: false,
        });
      }
    }
  });

  // An approved call is replayed from its stored arguments without the schema.
  it('keeps an unchecked id inside its path segment', async () => {
    answer({ id: POST });
    await getTool('facebook_get_post')!.tool.execute(credential, {
      postId: `${POST}?method=delete#`,
    });
    expect(calls[0]!.address).toBe(`${API}/${POST}%3Fmethod%3Ddelete%23`);
    expect(calls[0]!.params.method).toBeUndefined();
  });

  describe('publishing', () => {
    it('publishes text with a link', async () => {
      answer({ id: POST });
      expect(
        await run('facebook_publish_post', { message: 'Hello', link: 'https://example.com/' }),
      ).toEqual({ id: POST, url: `https://www.facebook.com/${POST}`, scheduledAt: undefined });
      expect(calls).toMatchObject([{ method: 'POST', address: `${API}/me/feed` }]);
      expect(calls[0]!.params).toEqual({
        message: 'Hello',
        link: 'https://example.com/',
        access_token: 'page-token',
      });
    });

    it('uploads the images unpublished and attaches them in order', async () => {
      answer({ id: '1' }, { id: '2' }, { id: POST });
      await run('facebook_publish_post', {
        message: 'Hello',
        imageUrls: ['https://cdn.example.com/a.png', 'https://cdn.example.com/b.png'],
      });
      expect(pinnedFetch.mock.calls.map(([url]) => url)).toEqual([
        'https://cdn.example.com/a.png',
        'https://cdn.example.com/b.png',
      ]);
      expect(pinnedFetch).toHaveBeenCalledWith(
        'https://cdn.example.com/a.png',
        expect.objectContaining({ publicOnly: true, ownFiles: 'caller' }),
      );
      expect(calls.map((c) => c.address)).toEqual([
        `${API}/me/photos`,
        `${API}/me/photos`,
        `${API}/me/feed`,
      ]);
      const photo = calls[0]!.params;
      expect(photo.published).toBe('false');
      expect(photo.temporary).toBeUndefined();
      expect(await (photo.source as File).text()).toBe('png-bytes');
      expect((photo.source as File).name).toBe('photo');
      expect(calls[2]!.params).toMatchObject({
        'attached_media[0]': '{"media_fbid":"1"}',
        'attached_media[1]': '{"media_fbid":"2"}',
      });
    });

    it('schedules a post with images', async () => {
      answer({ id: '1' }, { id: POST });
      await run('facebook_publish_post', {
        message: 'Hello',
        imageUrls: ['https://cdn.example.com/a.png'],
        scheduledAt: '2027-01-15T18:00:00+02:00',
      });
      expect(calls[0]!.params.temporary).toBe('true');
      expect(calls[1]!.params).toMatchObject({
        published: 'false',
        scheduled_publish_time: '1800028800',
        unpublished_content_type: 'SCHEDULED',
      });
    });

    it('takes a time only with an offset', () => {
      const at = (scheduledAt: string) =>
        accepts('facebook_publish_post', { message: 'Hello', scheduledAt });
      expect(at('2027-01-15T18:00:00Z')).toBe(true);
      expect(at('2027-01-15T18:00:00')).toBe(false);
      expect(at('tomorrow')).toBe(false);
    });

    it('refuses a link together with images before it uploads anything', async () => {
      const post = run('facebook_publish_post', {
        message: 'Hello',
        link: 'https://example.com',
        imageUrls: ['https://cdn.example.com/a.png'],
      });
      await expect(post).rejects.toThrow('a link or images, not both');
      expect(pinnedFetch).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('publishes nothing when an image cannot be fetched', async () => {
      pinnedFetch.mockRejectedValueOnce(new UrlNotAllowedError('url must not point to a host'));
      const post = run('facebook_publish_post', {
        message: 'Hello',
        imageUrls: ['http://10.0.0.1/a.png'],
      });
      await expect(post).rejects.toThrow('Cannot fetch http://10.0.0.1/a.png');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('starts nothing for a video that asks for sign-in', async () => {
      for (const key of ['facebook_publish_video', 'facebook_publish_reel']) {
        isClosedOwnFile.mockResolvedValueOnce(true);
        answer();
        await expect(run(key, CLIP)).rejects.toThrow(
          'this instance requires sign-in to open attachments',
        );
      }
      expect(calls).toEqual([]);
    });

    it('publishes a video by its URL', async () => {
      answer({ id: VIDEO });
      expect(await run('facebook_publish_video', CLIP)).toMatchObject({
        id: VIDEO,
        url: `https://www.facebook.com/${VIDEO}`,
      });
      expect(calls[0]).toMatchObject({
        address: `${API}/me/videos`,
        params: { file_url: CLIP.videoUrl, description: 'Demo' },
      });
    });

    it('publishes a reel in three steps', async () => {
      answer({ video_id: VIDEO }, { success: true }, { success: true });
      await run('facebook_publish_reel', {
        videoUrl: 'https://cdn.example.com/відео.mp4',
        description: 'Demo',
        isAiGenerated: true,
      });
      expect(calls.map((c) => [c.address, c.params.upload_phase])).toEqual([
        [`${API}/me/video_reels`, 'start'],
        [`https://rupload.facebook.com/video-upload/v27.0/${VIDEO}`, undefined],
        [`${API}/me/video_reels`, 'finish'],
      ]);
      expect(calls[1]!.headers.get('authorization')).toBe('OAuth page-token');
      expect(calls[1]!.headers.get('file_url')).toBe(
        'https://cdn.example.com/%D0%B2%D1%96%D0%B4%D0%B5%D0%BE.mp4',
      );
      expect(calls[2]!.params).toMatchObject({
        video_id: VIDEO,
        video_state: 'PUBLISHED',
        is_ai_generated: 'true',
      });
      expect(calls[2]!.params.scheduled_publish_time).toBeUndefined();
    });

    it('schedules a reel', async () => {
      answer({ video_id: VIDEO }, { success: true }, { success: true });
      await run('facebook_publish_reel', { ...CLIP, scheduledAt: '2027-01-15T16:00:00Z' });
      expect(calls[2]!.params).toMatchObject({
        video_state: 'SCHEDULED',
        scheduled_publish_time: '1800028800',
      });
    });

    it('does not publish a reel whose upload failed', async () => {
      answer(
        { video_id: VIDEO },
        Response.json(
          { debug_info: { type: 'ProcessingFailedError', message: 'Request processing failed' } },
          { status: 400 },
        ),
      );
      const reel = run('facebook_publish_reel', CLIP);
      await expect(reel).rejects.toThrow('Facebook API error (400): Request processing failed');
      expect(calls).toHaveLength(2);
    });

    it('names the reel when the answer to its publication is lost', async () => {
      answer({ video_id: VIDEO }, { success: true }, new Response('', { status: 502 }));
      const reel = run('facebook_publish_reel', CLIP);
      await expect(reel).rejects.toThrow(`Facebook API error (502). The reel ${VIDEO} may`);
    });
  });

  describe('posts', () => {
    it('lists each kind of posts from its own edge', async () => {
      answer({ data: [] }, { data: [] }, { data: [] });
      await run('facebook_list_posts');
      await run('facebook_list_posts', { list: 'scheduled' });
      await run('facebook_list_posts', { list: 'mentions' });
      expect(calls.map((c) => c.address)).toEqual([
        `${API}/me/published_posts`,
        `${API}/me/scheduled_posts`,
        `${API}/me/tagged`,
      ]);
    });

    it('returns the counts, the attachment ids and the time of a scheduled post', async () => {
      answer({
        id: POST,
        message: 'Hello',
        permalink_url: 'https://www.facebook.com/p/1',
        scheduled_publish_time: 1800028800,
        attachments: { data: [{ media_type: 'video', target: { id: VIDEO } }] },
        reactions: { data: [], summary: { total_count: 5 } },
        comments: { data: [], summary: { total_count: 2 } },
      });
      expect(await run('facebook_get_post', { postId: POST })).toMatchObject({
        id: POST,
        url: 'https://www.facebook.com/p/1',
        text: 'Hello',
        scheduledAt: '2027-01-15T16:00:00.000Z',
        attachments: [{ type: 'video', id: VIDEO }],
        reactions: 5,
        comments: 2,
        shares: 0,
      });
    });

    it('returns a cursor only when there is a next page', async () => {
      const cursors = { after: 'c1' };
      answer(
        { data: [], paging: { cursors, next: 'https://graph.facebook.com/next' } },
        { data: [], paging: { cursors } },
      );
      expect(await run('facebook_list_posts')).toMatchObject({ nextCursor: 'c1' });
      expect(await run('facebook_list_posts', { after: 'c1' })).toMatchObject({ nextCursor: null });
      expect(calls[1]!.params.after).toBe('c1');
    });

    it('updates and deletes a post', async () => {
      answer({ success: true }, { success: true });
      await run('facebook_update_post', { postId: POST, message: 'New' });
      await run('facebook_delete_post', { postId: POST });
      expect(calls).toMatchObject([
        { method: 'POST', address: `${API}/${POST}`, params: { message: 'New' } },
        { method: 'DELETE', address: `${API}/${POST}` },
      ]);
    });
  });

  describe('videos', () => {
    const video = (video_status: string, phases: object = {}) => ({
      id: VIDEO,
      status: { video_status, ...phases },
    });

    it('waits until the video is processed', async () => {
      answer(
        video('processing'),
        video('ready', { publishing_phase: { publish_status: 'published' } }),
      );
      expect(await run('facebook_get_video', { videoId: VIDEO, waitSeconds: 60 })).toMatchObject({
        status: 'ready',
        publishStatus: 'published',
        errors: [],
      });
      expect(sleepSpy).toHaveBeenCalledTimes(1);
    });

    it('stops waiting when a phase reports an error', async () => {
      answer(video('processing', { processing_phase: { error: { message: 'Too low' } } }));
      expect(await run('facebook_get_video', { videoId: VIDEO, waitSeconds: 60 })).toMatchObject({
        status: 'processing',
        errors: ['Too low'],
      });
      expect(sleepSpy).not.toHaveBeenCalled();
    });

    it('returns the state at once without waitSeconds', async () => {
      answer(video('processing'));
      expect(await run('facebook_get_video', { videoId: VIDEO })).toMatchObject({
        status: 'processing',
      });
    });
  });

  it('lists comments newest first, with replies on request', async () => {
    const reply = { id: '200_2', message: 'Yes', parent: { id: '200_1' }, is_hidden: true };
    answer({ data: [reply] }, { data: [] });
    expect(
      await run('facebook_list_comments', { objectId: POST, withReplies: true }),
    ).toMatchObject({
      comments: [{ id: '200_2', parentId: '200_1', text: 'Yes', isHidden: true }],
    });
    await run('facebook_list_comments', { objectId: POST, order: 'oldest' });
    expect(calls).toMatchObject([
      {
        address: `${API}/${POST}/comments`,
        params: { filter: 'stream', order: 'reverse_chronological' },
      },
      { params: { filter: 'toplevel', order: 'chronological' } },
    ]);
  });

  it('shows a hidden comment again and deletes one', async () => {
    answer({ can_hide: true }, { success: true }, { can_hide: false }, { success: true });
    await run('facebook_hide_comment', { commentId: '200_1', hide: false });
    await run('facebook_delete_comment', { commentId: '200_1' });
    expect(calls).toMatchObject([
      { method: 'GET', address: `${API}/200_1`, params: { fields: 'can_hide' } },
      { method: 'POST', address: `${API}/200_1`, params: { is_hidden: 'false' } },
      { method: 'GET' },
      { method: 'DELETE', address: `${API}/200_1` },
    ]);
  });

  it('does not hide or delete a post or a video given as a comment', async () => {
    const notComment = Response.json(
      { error: { code: 100, message: '(#100) Tried accessing nonexisting field (can_hide)' } },
      { status: 400 },
    );
    answer(notComment, notComment.clone());
    const hidden = run('facebook_hide_comment', { commentId: POST, hide: true });
    await expect(hidden).rejects.toThrow('nonexisting field (can_hide)');
    const deleted = run('facebook_delete_comment', { commentId: VIDEO });
    await expect(deleted).rejects.toThrow('nonexisting field (can_hide)');
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET']);
  });

  describe('insights', () => {
    it('reads Page metrics from the first day through the last', async () => {
      answer({
        data: [
          { name: 'page_media_view', values: [{ value: 7, end_time: '2026-12-02T08:00:00+0000' }] },
        ],
      });
      expect(
        await run('facebook_page_insights', {
          metrics: ['page_media_view', 'page_follows'],
          since: '2026-12-01',
          until: '2026-12-31',
        }),
      ).toEqual({
        metrics: [
          {
            name: 'page_media_view',
            values: [{ value: 7, periodEnd: '2026-12-02T08:00:00+0000' }],
          },
        ],
      });
      expect(calls[0]!.params).toMatchObject({
        metric: 'page_media_view,page_follows',
        period: 'day',
        since: '1796083200',
        until: '1798761600',
      });
    });

    it('refuses a metric Facebook has removed', () => {
      expect(accepts('facebook_page_insights', { metrics: ['page_impressions'] })).toBe(false);
    });

    it('returns the lifetime values of a post and of a video by name', async () => {
      answer(
        { data: [{ name: 'post_media_view', values: [{ value: 9 }] }] },
        { data: [{ name: 'fb_reels_total_plays', values: [{ value: 4 }] }] },
      );
      expect(await run('facebook_post_insights', { postId: POST })).toEqual({ post_media_view: 9 });
      expect(await run('facebook_video_insights', { videoId: VIDEO })).toEqual({
        fb_reels_total_plays: 4,
      });
      expect(calls[0]!.params.period).toBe('lifetime');
      expect(calls[1]).toMatchObject({ address: `${API}/${VIDEO}/video_insights` });
      expect(calls[1]!.params.metric).toBeUndefined();
    });
  });

  describe('errors', () => {
    it('throws an error Facebook sends with status 200', async () => {
      answer({ error: { message: '(#100) Invalid parameter', code: 100 } });
      await expect(run('facebook_get_page')).rejects.toThrow(
        'Facebook API error (100): (#100) Invalid parameter',
      );
    });

    it('says what to do about a token that no longer works', async () => {
      answer(Response.json({ error: { message: 'Session expired.', code: 190 } }, { status: 400 }));
      await expect(run('facebook_get_page')).rejects.toThrow(
        'Facebook API error (190): Session expired. A person has to create a new Page access token',
      );
    });
  });

  describe('verify', () => {
    const check = (body: object, status = 200) => {
      answer(Response.json(body, { status }));
      return verifyFacebook(credential, new AbortController().signal);
    };

    it('accepts the token of a Page', async () => {
      expect(await check({ id: '100', category: 'Brand' })).toBe('valid');
      expect(calls[0]).toMatchObject({
        address: `${API}/me`,
        params: { fields: 'id,category', access_token: 'page-token' },
      });
    });

    it('rejects a wrong token and the token of a person', async () => {
      expect(await check({ error: { code: 190 } }, 400)).toBe('rejected');
      expect(await check({ error: { code: 100 } }, 400)).toBe('rejected');
    });

    it('gives no verdict on an outage or a page that is not JSON', async () => {
      expect(await check({ error: { code: 2 } }, 500)).toBe('unavailable');
      answer(new Response('<html>'));
      expect(await verifyFacebook(credential, new AbortController().signal)).toBe('unavailable');
    });
  });
});
