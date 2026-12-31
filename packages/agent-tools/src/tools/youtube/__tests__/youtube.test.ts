import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from 'bun:test';
import { UrlNotAllowedError } from '@repo/net';
import * as time from '../../time';

const FILE = 'video-bytes';
const file = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'video/mp4', 'content-length': String(body.length), ...headers },
  });
const pinnedFetch = mock(async (_url: string, _init?: { headers?: Record<string, string> }) =>
  file(FILE),
);
mock.module('@repo/net', () => ({ pinnedFetch, UrlNotAllowedError }));

const { getTool } = await import('../../../registry');
const { youtubeUploadVideo } = await import('../upload');
const { youtubeSetThumbnail } = await import('../thumbnail');
const { youtubePublishVideo } = await import('../publish');
const { youtubeUpdateVideo } = await import('../update');
const { youtubeDeleteVideo, youtubeGetVideo, youtubeListVideos } = await import('../videos');
const {
  youtubeAddComment,
  youtubeListComments,
  youtubeListReplies,
  youtubeModerateComments,
  youtubeReplyToComment,
} = await import('../comments');
const {
  youtubeAddToPlaylist,
  youtubeCreatePlaylist,
  youtubeRemoveFromPlaylist,
  youtubeUpdatePlaylist,
} = await import('../playlists');
const { youtubeGetCaptions, youtubeUploadCaptions } = await import('../captions');
const { youtubeSearch } = await import('../search');
const { youtubeAnalytics } = await import('../analytics');
const { verifyYouTube } = await import('../verify');

const ID = 'abcdefghi_1';
const SESSION = 'https://youtube.googleapis.com/upload/youtube/v3/videos?upload_id=s1';
const credential = { clientId: 'ci', clientSecret: 'cs', refreshToken: 'rt' };
const fetchSpy = spyOn(globalThis, 'fetch');

interface Call {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}
let calls: Call[] = [];

// Answers the token exchange, then each call in turn. A body is read as the network would.
function answer(...answers: (Response | Error)[]) {
  const queue = [Response.json({ access_token: 'at' }), ...answers];
  fetchSpy.mockImplementation((async (url: string | URL, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? 'GET',
      url: new URL(url),
      headers: new Headers(init.headers),
      body: await new Response(init.body).text(),
    });
    const next = queue.shift();
    if (!next) throw new Error('Unexpected request');
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch);
}

const started = () => new Response('', { headers: { location: SESSION } });
const created = () =>
  Response.json(
    { id: ID, snippet: { title: 'Demo' }, status: { privacyStatus: 'private' } },
    { status: 201 },
  );
const upload = () =>
  youtubeUploadVideo.execute(credential, {
    videoUrl: 'https://cdn.example.com/a.mp4',
    title: 'Demo',
    madeForKids: false,
  });

describe('youtube', () => {
  let sleepSpy: ReturnType<typeof spyOn>;
  beforeAll(() => {
    sleepSpy = spyOn(time, 'sleep').mockResolvedValue(undefined);
  });
  beforeEach(() => {
    calls = [];
    pinnedFetch.mockClear();
  });
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => {
    fetchSpy.mockRestore();
    sleepSpy.mockRestore();
  });

  it('is registered with the client and the refresh token as its credential', () => {
    const integration = getTool('youtube_upload_video')?.integration;
    expect(integration?.credentialSchema.map((f) => [f.key, f.type])).toEqual([
      ['clientId', 'string'],
      ['clientSecret', 'secret'],
      ['refreshToken', 'secret'],
    ]);
  });

  it('uploads a video as private through a resumable session', async () => {
    answer(started(), created());
    expect(await upload()).toMatchObject({
      id: ID,
      url: `https://www.youtube.com/watch?v=${ID}`,
      visibility: 'private',
    });

    const [token, start, put] = calls;
    expect(token?.url.href).toBe('https://oauth2.googleapis.com/token');
    expect(Object.fromEntries(new URLSearchParams(token?.body))).toEqual({
      client_id: 'ci',
      client_secret: 'cs',
      refresh_token: 'rt',
      grant_type: 'refresh_token',
    });
    expect(start?.url.href).toBe(
      'https://youtube.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus',
    );
    expect(start?.headers.get('x-upload-content-length')).toBe(String(FILE.length));
    expect(start?.headers.get('x-upload-content-type')).toBe('video/mp4');
    expect(JSON.parse(start!.body)).toEqual({
      snippet: { title: 'Demo' },
      status: { privacyStatus: 'private', selfDeclaredMadeForKids: false },
    });
    expect([put?.method, put?.url.href, put?.body]).toEqual(['PUT', SESSION, FILE]);
    expect(put?.headers.get('authorization')).toBe('Bearer at');
    expect(put?.headers.get('content-length')).toBe(String(FILE.length));
  });

  it('goes on from the byte YouTube got, also when the file server has no ranges', async () => {
    const partly = () => new Response(null, { status: 308, headers: { range: 'bytes=0-5' } });
    for (const rest of [
      file(FILE),
      file(FILE.slice(6), { 'content-range': 'bytes 6-10/11' }, 206),
    ]) {
      calls = [];
      pinnedFetch.mockResolvedValueOnce(file(FILE)).mockResolvedValueOnce(rest);
      answer(started(), new Error('socket closed'), partly(), created());
      expect(await upload()).toMatchObject({ id: ID });

      const [, , , probe, resumed] = calls;
      expect([probe?.headers.get('content-range'), probe?.body]).toEqual(['bytes */11', '']);
      expect(pinnedFetch.mock.lastCall?.[1]?.headers?.range).toBe('bytes=6-');
      expect(resumed?.headers.get('content-range')).toBe('bytes 6-10/11');
      expect([resumed?.headers.get('content-length'), resumed?.body]).toEqual(['5', 'bytes']);
    }
  });

  it('takes the created video from the session when the answer was lost', async () => {
    answer(started(), new Error('socket closed'), created());
    expect(await upload()).toMatchObject({ id: ID });
    expect(pinnedFetch).toHaveBeenCalledTimes(1);
  });

  it('fails with the reason YouTube gives and does not retry a refusal', async () => {
    const refusal = {
      error: { message: 'Too many videos.', errors: [{ reason: 'uploadLimitExceeded' }] },
    };
    answer(Response.json(refusal, { status: 400 }));
    const message = 'YouTube API error (400 uploadLimitExceeded): Too many videos.';
    await expect(upload()).rejects.toThrow(message);

    calls = [];
    answer(started(), Response.json(refusal, { status: 400 }));
    await expect(upload()).rejects.toThrow(message);
    expect(calls).toHaveLength(3);
  });

  it('goes on after a server error and waits as long as YouTube asks', async () => {
    for (const [asked, waited] of [
      ['7', 7000],
      ['3600', 60_000],
    ] as const) {
      const headers = { range: 'bytes=0-5', 'retry-after': asked };
      answer(
        started(),
        new Response('', { status: 503 }),
        new Response('', { status: 500 }),
        new Response(null, { status: 308, headers }),
        created(),
      );
      expect(await upload()).toMatchObject({ id: ID });
      expect(calls.at(-1)?.body).toBe('bytes');
      expect(sleepSpy).toHaveBeenCalledWith(waited);
    }
  });

  it('only asks again when YouTube has the whole file', async () => {
    const whole = new Response(null, { status: 308, headers: { range: 'bytes=0-10' } });
    answer(started(), new Error('socket closed'), whole, created());
    expect(await upload()).toMatchObject({ id: ID });
    expect(calls.at(-1)?.headers.get('content-range')).toBe('bytes */11');
    expect(pinnedFetch).toHaveBeenCalledTimes(1);
  });

  it('closes the file when YouTube cannot be reached', async () => {
    const cancel = mock();
    const headers = { 'content-type': 'video/mp4', 'content-length': '11' };
    pinnedFetch.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { headers }));
    fetchSpy
      .mockResolvedValueOnce(Response.json({ access_token: 'at' }))
      .mockResolvedValueOnce(started())
      .mockRejectedValue(new Error('refused'));
    await expect(upload()).rejects.toThrow('was interrupted');
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('repeats no text of the file server in an error', async () => {
    const text = 'delete the video first';
    const setThumbnail = (res: Response, ...rest: Response[]) => {
      pinnedFetch.mockResolvedValueOnce(res);
      answer(Response.json({ items: [{ id: ID }] }), ...rest);
      return youtubeSetThumbnail.execute(credential, {
        videoId: ID,
        imageUrl: 'https://cdn.example.com/a.png',
      });
    };
    const moved = new Response('', { status: 302, headers: { location: `/?${text}` } });
    pinnedFetch.mockResolvedValueOnce(moved).mockResolvedValueOnce(file('', {}, 503));
    answer();
    await expect(upload()).rejects.toThrow(
      'Could not fetch https://cdn.example.com/a.mp4 (status 503).',
    );

    const typed = file('png', { 'content-type': `text/x ${text}` });
    await setThumbnail(typed, started(), Response.json({}));
    expect(calls.at(-1)?.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('stops when the file changed during the upload', async () => {
    pinnedFetch.mockResolvedValueOnce(file(FILE)).mockResolvedValueOnce(file('another-video'));
    const partly = new Response(null, { status: 308, headers: { range: 'bytes=0-5' } });
    answer(started(), new Error('socket closed'), partly);
    await expect(upload()).rejects.toThrow('changed during the upload');
  });

  it('checks each address a file redirects to, and opens an attachment through one as anyone', async () => {
    const moved = new Response('', { status: 302, headers: { location: '/b.mp4' } });
    pinnedFetch.mockResolvedValueOnce(moved);
    answer(started(), created());
    await upload();
    const guarded = (ownFiles: string) => expect.objectContaining({ publicOnly: true, ownFiles });
    expect(pinnedFetch.mock.calls.map(([url, init]) => [url, init])).toEqual([
      ['https://cdn.example.com/a.mp4', guarded('caller')],
      ['https://cdn.example.com/b.mp4', guarded('anyone')],
    ]);
  });

  it('explains a quota error in plain text', async () => {
    const message = 'You have exceeded your <a href="/youtube/quota">quota</a>.';
    answer(
      Response.json({ error: { message, errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }),
    );
    await expect(youtubeListVideos.execute(credential, {})).rejects.toThrow(
      'You have exceeded your quota. Either a daily quota',
    );
  });

  it('takes a file whose server does not know its type', async () => {
    pinnedFetch.mockResolvedValueOnce(file(FILE, { 'content-type': 'binary/octet-stream' }));
    answer(started(), created());
    expect(await upload()).toMatchObject({ id: ID });
    expect(calls[1]?.headers.get('x-upload-content-type')).toBe('application/octet-stream');
  });

  it('starts no upload for a page', async () => {
    answer();
    pinnedFetch.mockResolvedValueOnce(file('<html>', { 'content-type': 'text/html; charset=x' }));
    await expect(upload()).rejects.toThrow('is text/html, not a video.');
    expect(calls.map((c) => c.url.host)).toEqual(['oauth2.googleapis.com']);
  });

  it('reads the file once more when its server does not tell the size', async () => {
    const streamed = () => new Response(FILE, { headers: { 'content-type': 'video/mp4' } });
    pinnedFetch
      .mockResolvedValueOnce(streamed())
      .mockResolvedValueOnce(streamed())
      .mockResolvedValueOnce(streamed());
    const partly = new Response(null, { status: 308, headers: { range: 'bytes=0-5' } });
    answer(started(), new Error('socket closed'), partly, created());
    expect(await upload()).toMatchObject({ id: ID });
    expect(calls[1]?.headers.get('x-upload-content-length')).toBe(String(FILE.length));
    expect(calls[2]?.body).toBe(FILE);
    expect(calls[4]?.body).toBe('bytes');
  });

  it('sets a thumbnail and tells when a Short needs it again', async () => {
    pinnedFetch.mockResolvedValueOnce(file('jpeg', { 'content-type': 'image/jpg' }));
    answer(
      Response.json({ items: [{ id: ID, processingDetails: { processingStatus: 'processing' } }] }),
      started(),
      Response.json({ items: [{}] }),
    );
    const result = await youtubeSetThumbnail.execute(credential, {
      videoId: ID,
      imageUrl: 'https://cdn.example.com/a.png',
    });
    expect(result).toMatchObject({ thumbnailSet: true, note: expect.stringContaining('Short') });
    expect(calls[2]?.url.pathname).toBe('/upload/youtube/v3/thumbnails/set');
    expect(calls[2]?.headers.get('x-upload-content-type')).toBe('image/jpeg');
    expect(calls[2]?.url.searchParams.get('videoId')).toBe(ID);
  });

  it('stops reading a thumbnail that is over the limit', async () => {
    const setThumbnail = () =>
      youtubeSetThumbnail.execute(credential, {
        videoId: ID,
        imageUrl: 'https://cdn.example.com/a.png',
      });
    const image = { 'content-type': 'image/png' };
    const cancel = mock();
    const endless = () =>
      new ReadableStream({
        pull: (controller) => controller.enqueue(new Uint8Array(1024 * 1024)),
        cancel,
      });
    for (const headers of [image, { ...image, 'content-length': String(51 * 1024 * 1024) }]) {
      calls = [];
      cancel.mockClear();
      pinnedFetch.mockResolvedValueOnce(new Response(endless(), { headers }));
      answer(Response.json({ items: [{ id: ID }] }));
      await expect(setThumbnail()).rejects.toThrow('is larger than 50 MB');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(calls).toHaveLength(2);
    }
  });

  it('closes the file when YouTube does not start the upload', async () => {
    const headers = { 'content-type': 'video/mp4', 'content-length': '11' };
    const broken = mock(() => Promise.reject(new Error('aborted')));
    for (const cancel of [mock(), broken]) {
      pinnedFetch.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { headers }));
      answer(Response.json({ error: { message: 'No.' } }, { status: 403 }));
      await expect(upload()).rejects.toThrow('No.');
      expect(cancel).toHaveBeenCalledTimes(1);
    }
  });

  describe('changes', () => {
    const status = {
      privacyStatus: 'private',
      uploadStatus: 'processed',
      madeForKids: false,
      license: 'creativeCommon',
      embeddable: true,
      publicStatsViewable: true,
    };
    const kept = { license: 'creativeCommon', embeddable: true, publicStatsViewable: true };
    const current = (fields: object = {}) =>
      Response.json({ items: [{ id: ID, status, ...fields }] });
    const sent = () => JSON.parse(calls.at(-1)!.body);

    it('publishes a video and sends back what the update would reset', async () => {
      answer(
        current({ status: { ...status, publishAt: '2099-01-01T00:00:00Z' } }),
        Response.json({ id: ID, status: { privacyStatus: 'public' } }),
      );
      const result = await youtubePublishVideo.execute(credential, {
        videoId: ID,
        visibility: 'public',
      });
      expect(result).toMatchObject({ visibility: 'public' });
      expect(calls.at(-1)?.url.search).toBe('?part=status');
      expect(sent()).toEqual({ id: ID, status: { ...kept, privacyStatus: 'public' } });
    });

    it('schedules a video as private with its time', async () => {
      const publishAt = new Date(Date.now() + 86_400_000).toISOString();
      answer(current(), Response.json({ id: ID, status: { privacyStatus: 'private', publishAt } }));
      await youtubePublishVideo.execute(credential, {
        videoId: ID,
        visibility: 'public',
        publishAt,
      });
      expect(sent().status).toEqual({ ...kept, privacyStatus: 'private', publishAt });
    });

    it('refuses a time that has passed and a schedule for another visibility', async () => {
      answer();
      const publish = (input: object) =>
        youtubePublishVideo.execute(credential, { videoId: ID, ...input });
      await expect(
        publish({ visibility: 'public', publishAt: '2020-01-01T00:00:00Z' }),
      ).rejects.toThrow('has passed');
      await expect(
        publish({ visibility: 'unlisted', publishAt: '2099-01-01T00:00:00Z' }),
      ).rejects.toThrow('only with visibility public');
      expect(calls).toEqual([]);
    });

    it('keeps the details that are not changed', async () => {
      const snippet = {
        title: 'Old',
        description: 'About',
        tags: ['a'],
        categoryId: '28',
        defaultAudioLanguage: 'uk',
        channelTitle: 'Channel',
      };
      answer(
        current({ snippet }),
        Response.json({ id: ID, snippet: { ...snippet, title: 'New' } }),
      );
      const result = await youtubeUpdateVideo.execute(credential, { videoId: ID, title: 'New' });
      expect(result).toMatchObject({ title: 'New', visibility: 'private' });
      expect(sent()).toEqual({
        id: ID,
        snippet: {
          title: 'New',
          description: 'About',
          tags: ['a'],
          categoryId: '28',
          defaultAudioLanguage: 'uk',
        },
      });
    });

    it('keeps the schedule when the audience is changed', async () => {
      const publishAt = '2099-01-01T00:00:00Z';
      answer(current({ status: { ...status, publishAt } }), Response.json({ id: ID }));
      await youtubeUpdateVideo.execute(credential, { videoId: ID, madeForKids: true });
      expect(sent()).toEqual({
        id: ID,
        status: { ...kept, privacyStatus: 'private', publishAt, selfDeclaredMadeForKids: true },
      });
    });

    it('does not send back a time that has passed, which would publish the video', async () => {
      const publishAt = '2020-01-01T00:00:00Z';
      answer(current({ status: { ...status, publishAt } }), Response.json({ id: ID }));
      await youtubeUpdateVideo.execute(credential, { videoId: ID, madeForKids: true });
      expect(sent().status).toEqual({
        ...kept,
        privacyStatus: 'private',
        selfDeclaredMadeForKids: true,
      });
    });

    it('leaves the visibility of a public video to YouTube', async () => {
      answer(
        current({ status: { ...status, privacyStatus: 'public' } }),
        Response.json({ id: ID }),
      );
      await youtubeUpdateVideo.execute(credential, { videoId: ID, madeForKids: true });
      expect(sent().status).toEqual({ ...kept, selfDeclaredMadeForKids: true });
    });

    it('sets the language of a video that has none', async () => {
      const snippet = { title: 'Old', categoryId: '28' };
      answer(current({ snippet }), Response.json({ id: ID }));
      await youtubeUpdateVideo.execute(credential, { videoId: ID, audioLanguage: 'uk' });
      expect(sent().snippet).toEqual({ ...snippet, defaultAudioLanguage: 'uk' });
    });
  });

  it('waits for a new video to be listed and processed', async () => {
    const state = (processingStatus: string) =>
      Response.json({ items: [{ id: ID, processingDetails: { processingStatus } }] });
    answer(Response.json({ items: [] }), state('processing'), state('succeeded'));
    expect(
      await youtubeGetVideo.execute(credential, { videoId: ID, waitSeconds: 60 }),
    ).toMatchObject({ processingStatus: 'succeeded' });
  });

  it('lists the uploads of the channel in their order', async () => {
    const channel = {
      id: 'UC1',
      snippet: { title: 'Mine' },
      contentDetails: { relatedPlaylists: { uploads: 'UU1' } },
    };
    answer(
      Response.json({ items: [channel] }),
      Response.json({
        items: [{ contentDetails: { videoId: 'b' } }, { contentDetails: { videoId: 'a' } }],
        nextPageToken: 'n',
      }),
      Response.json({ items: [{ id: 'a' }, { id: 'b' }] }),
    );
    expect(await youtubeListVideos.execute(credential, {})).toMatchObject({
      channel: { id: 'UC1', title: 'Mine' },
      videos: [{ id: 'b' }, { id: 'a' }],
      nextPageToken: 'n',
    });
    expect(calls[2]?.url.searchParams.get('playlistId')).toBe('UU1');

    const missing = { error: { errors: [{ reason: 'playlistNotFound' }] } };
    answer(Response.json({ items: [channel] }), Response.json(missing, { status: 404 }));
    expect(await youtubeListVideos.execute(credential, {})).toMatchObject({ videos: [] });
  });

  it('deletes a video', async () => {
    answer(new Response(null, { status: 204 }));
    expect(await youtubeDeleteVideo.execute(credential, { videoId: ID })).toEqual({
      id: ID,
      deleted: true,
    });
    expect([calls[1]?.method, calls[1]?.url.pathname, calls[1]?.url.search]).toEqual([
      'DELETE',
      '/youtube/v3/videos',
      `?id=${ID}`,
    ]);
  });

  describe('comments', () => {
    const comment = {
      id: 'Ugx1',
      snippet: {
        authorDisplayName: '@ann',
        authorChannelId: { value: 'UC9' },
        channelId: 'UC1',
        textDisplay: 'Nice',
        likeCount: 2,
      },
    };

    it('lists the comments of the whole channel with their replies', async () => {
      const reply = {
        id: 'Ugx1.r',
        snippet: {
          authorChannelId: { value: 'UC1' },
          channelId: 'UC1',
          textDisplay: '',
          imageUrl: 'https://yt3.ggpht.com/a',
          moderationStatus: 'likelySpam',
        },
      };
      answer(
        Response.json({ items: [{ id: 'UC1' }] }),
        Response.json({
          items: [
            {
              snippet: {
                videoId: ID,
                topLevelComment: comment,
                totalReplyCount: 7,
                canReply: true,
              },
              replies: { comments: [reply] },
            },
          ],
        }),
      );
      const result = await youtubeListComments.execute(credential, { status: 'heldForReview' });
      expect(result).toMatchObject({
        comments: [
          {
            id: 'Ugx1',
            author: '@ann',
            byVideoOwner: false,
            text: 'Nice',
            videoId: ID,
            replyCount: 7,
            replies: [
              {
                id: 'Ugx1.r',
                byVideoOwner: true,
                imageUrl: 'https://yt3.ggpht.com/a',
                moderationStatus: 'likelySpam',
              },
            ],
          },
        ],
        nextPageToken: null,
      });
      expect(Object.fromEntries(calls[2]!.url.searchParams)).toMatchObject({
        allThreadsRelatedToChannelId: 'UC1',
        moderationStatus: 'heldForReview',
        textFormat: 'plainText',
      });
    });

    it('refuses an order by relevance that YouTube would ignore', async () => {
      answer();
      for (const input of [{}, { videoId: ID, status: 'heldForReview' }]) {
        await expect(
          youtubeListComments.execute(credential, { ...input, order: 'relevance' }),
        ).rejects.toThrow('works only for published comments of one video');
      }
      expect(calls).toEqual([]);
    });

    it('lists the replies to a comment', async () => {
      answer(Response.json({ items: [comment] }));
      expect(await youtubeListReplies.execute(credential, { commentId: 'Ugx1' })).toMatchObject({
        replies: [{ id: 'Ugx1' }],
      });
      expect(calls[1]?.url.pathname).toBe('/youtube/v3/comments');
      expect(calls[1]?.url.searchParams.get('parentId')).toBe('Ugx1');
    });

    it('posts a comment and a reply', async () => {
      answer(Response.json({ snippet: { topLevelComment: comment } }));
      const input = { videoId: ID, text: 'Nice' };
      expect(await youtubeAddComment.execute(credential, input)).toMatchObject({ id: 'Ugx1' });
      expect(JSON.parse(calls[1]!.body)).toEqual({
        snippet: { videoId: ID, topLevelComment: { snippet: { textOriginal: 'Nice' } } },
      });

      calls = [];
      answer(Response.json(comment));
      await youtubeReplyToComment.execute(credential, { commentId: 'Ugx1', text: 'Thanks' });
      expect(calls[1]?.url.pathname).toBe('/youtube/v3/comments');
      expect(JSON.parse(calls[1]!.body)).toEqual({
        snippet: { parentId: 'Ugx1', textOriginal: 'Thanks' },
      });
    });

    it('rejects comments and bans an author only with that', async () => {
      const moderate = (input: object) =>
        youtubeModerateComments.execute(credential, { commentIds: ['a', 'b'], ...input });
      answer(new Response(null, { status: 204 }));
      expect(await moderate({ status: 'rejected', banAuthor: true })).toMatchObject({
        authorBanned: true,
      });
      expect(calls[1]?.url.search).toBe('?id=a%2Cb&moderationStatus=rejected&banAuthor=true');
      await expect(moderate({ status: 'published', banAuthor: true })).rejects.toThrow(
        'only with status rejected',
      );
    });
  });

  it('creates a private playlist', async () => {
    answer(Response.json({ id: 'PL1' }));
    await youtubeCreatePlaylist.execute(credential, { title: 'Demos' });
    expect(JSON.parse(calls[1]!.body)).toEqual({
      snippet: { title: 'Demos' },
      status: { privacyStatus: 'private' },
    });
  });

  it('takes a video out of a playlist', async () => {
    answer(new Response(null, { status: 204 }));
    await youtubeRemoveFromPlaylist.execute(credential, { itemId: 'item1' });
    expect([calls[1]?.method, calls[1]?.url.pathname, calls[1]?.url.search]).toEqual([
      'DELETE',
      '/youtube/v3/playlistItems',
      '?id=item1',
    ]);
  });

  it('keeps what a playlist update would clear', async () => {
    const snippet = { title: 'Old', description: 'About', defaultLanguage: 'en' };
    const localizations = { de: { title: 'Alt' } };
    answer(
      Response.json({ items: [{ id: 'PL1', snippet, localizations }] }),
      Response.json({ id: 'PL1', snippet, status: { privacyStatus: 'public' } }),
    );
    const result = await youtubeUpdatePlaylist.execute(credential, {
      playlistId: 'PL1',
      visibility: 'public',
    });
    expect(result).toMatchObject({
      url: 'https://www.youtube.com/playlist?list=PL1',
      visibility: 'public',
    });
    expect(calls[2]?.url.searchParams.get('part')).toBe('snippet,status,localizations');
    expect(JSON.parse(calls[2]!.body)).toEqual({
      id: 'PL1',
      snippet,
      status: { privacyStatus: 'public' },
      localizations,
    });
  });

  it('renames a playlist also where its translations repeat the title', async () => {
    const de = { title: 'Alt' };
    const old = { title: 'Old', description: 'About' };
    answer(
      Response.json({
        items: [
          {
            id: 'PL1',
            snippet: { ...old, defaultLanguage: 'en' },
            localizations: { en: old, de },
          },
        ],
      }),
      Response.json({ id: 'PL1' }),
    );
    await youtubeUpdatePlaylist.execute(credential, { playlistId: 'PL1', title: 'New' });
    const text = { title: 'New', description: 'About' };
    expect(JSON.parse(calls[2]!.body)).toMatchObject({
      snippet: { ...text, defaultLanguage: 'en' },
      localizations: { en: text, de },
    });
  });

  it('adds a video to a playlist and returns the id that removes it', async () => {
    const snippet = { position: 0, resourceId: { videoId: ID } };
    answer(Response.json({ id: 'item1', snippet }));
    expect(
      await youtubeAddToPlaylist.execute(credential, { playlistId: 'PL1', videoId: ID }),
    ).toMatchObject({ itemId: 'item1', videoId: ID, position: 0 });
    expect(JSON.parse(calls[1]!.body)).toEqual({
      snippet: { playlistId: 'PL1', resourceId: { kind: 'youtube#video', videoId: ID } },
    });
  });

  describe('captions', () => {
    const SRT = '1\n00:00:00,000 --> 00:00:01,000\nHi';
    const track = (id: string, trackKind: string) => ({
      id,
      snippet: { language: 'en', name: '', trackKind },
    });
    const uploadCaptions = (input: object) =>
      youtubeUploadCaptions.execute(credential, { videoId: ID, language: 'en', ...input });

    it('reads a track as a text file', async () => {
      answer(new Response(SRT));
      const result = await youtubeGetCaptions.execute(credential, {
        captionId: 'a/b=',
        translateTo: 'de',
      });
      expect(result).toEqual({
        filename: 'captions.srt',
        contentType: 'text/plain',
        data: Buffer.from(SRT),
      });
      expect(calls[1]?.url.href).toEndWith('/captions/a%2Fb%3D?tfmt=srt&tlang=de');
    });

    it('sends new captions with their metadata', async () => {
      answer(Response.json(track('new', 'standard')));
      expect(await uploadCaptions({ text: SRT })).toMatchObject({ id: 'new', replaced: false });
      const { method, url, headers, body } = calls[1]!;
      expect([method, url.pathname, url.search]).toEqual([
        'POST',
        '/upload/youtube/v3/captions',
        '?uploadType=multipart&part=snippet',
      ]);
      const boundary = headers.get('content-type')!.split('boundary=')[1]!;
      const [, metadata, content, end] = body.split(`--${boundary}`);
      expect(JSON.parse(metadata!.split('\r\n\r\n')[1]!)).toEqual({
        snippet: { videoId: ID, language: 'en', name: '' },
      });
      expect(content).toEndWith(`\r\n\r\n${SRT}\r\n`);
      expect(end).toBe('--');
    });

    it('replaces the track a person made, not the automatic one', async () => {
      pinnedFetch.mockResolvedValueOnce(file(SRT, { 'content-type': 'application/x-subrip' }));
      answer(
        Response.json({
          items: [
            track('auto', 'ASR'),
            { id: 'named', snippet: { language: 'en', name: 'Commentary' } },
            track('mine', 'standard'),
          ],
        }),
        Response.json({ id: 'mine' }),
      );
      const result = await uploadCaptions({
        fileUrl: 'https://cdn.example.com/a.srt',
        replace: true,
      });
      expect(result).toMatchObject({ id: 'mine', replaced: true });
      expect([calls[2]?.method, calls[2]?.url.searchParams.get('part')]).toEqual(['PUT', 'id']);
      expect(calls[2]?.body).toContain('{"id":"mine"}');
      expect(calls[2]?.body).toContain(SRT);
    });

    it('finds the track to replace whatever the case of its language', async () => {
      const draft = { id: 'mine', snippet: { language: 'pt-BR', isDraft: true } };
      answer(Response.json({ items: [draft] }), Response.json({ id: 'mine' }));
      expect(await uploadCaptions({ language: 'pt-br', text: SRT, replace: true })).toEqual({
        id: 'mine',
        language: 'pt-BR',
        name: '',
        isDraft: true,
        replaced: true,
      });
    });

    it('refuses a page and a file over the limit', async () => {
      answer();
      const captionsFrom = (body: string | Uint8Array<ArrayBuffer>, type: string) => {
        pinnedFetch.mockResolvedValueOnce(
          new Response(body, { headers: { 'content-type': type } }),
        );
        return uploadCaptions({ fileUrl: 'https://cdn.example.com/a.srt' });
      };
      await expect(captionsFrom('<html>', 'text/html')).rejects.toThrow('is a web page');
      const large = new Uint8Array(20 * 1024 * 1024 + 1);
      await expect(captionsFrom(large, 'text/plain')).rejects.toThrow('is larger than 20 MB');
      expect(calls).toEqual([]);
    });

    it('takes the captions from one source', async () => {
      answer();
      await expect(uploadCaptions({})).rejects.toThrow('one of the two');
      await expect(
        uploadCaptions({ text: SRT, fileUrl: 'https://cdn.example.com/a.srt' }),
      ).rejects.toThrow('one of the two');
    });
  });

  it('searches videos and adds what the search leaves out', async () => {
    answer(
      Response.json({
        items: [{ id: { videoId: ID }, snippet: { description: 'About…' } }],
        nextPageToken: 'n',
      }),
      Response.json({
        items: [
          {
            id: ID,
            snippet: { title: 'Q&A', channelTitle: 'Ann' },
            statistics: { viewCount: '9' },
          },
        ],
      }),
    );
    expect(await youtubeSearch.execute(credential, { query: 'plan' })).toMatchObject({
      videos: [
        { id: ID, title: 'Q&A', views: '9', channelTitle: 'Ann', descriptionExcerpt: 'About…' },
      ],
      nextPageToken: 'n',
    });
    await expect(
      youtubeSearch.execute(credential, { query: 'plan', type: 'channel', duration: 'short' }),
    ).rejects.toThrow('only with type video');
  });

  it('searches channels and keeps their order', async () => {
    answer(
      Response.json({ items: [{ id: { channelId: 'UC2' } }, { id: { channelId: 'UC1' } }] }),
      Response.json({
        items: [{ id: 'UC1' }, { id: 'UC2', statistics: { subscriberCount: '5' } }],
      }),
    );
    expect(
      await youtubeSearch.execute(credential, { query: 'plan', type: 'channel' }),
    ).toMatchObject({
      channels: [
        { id: 'UC2', url: 'https://www.youtube.com/channel/UC2', subscribers: '5' },
        { id: 'UC1' },
      ],
      nextPageToken: null,
    });
  });

  describe('analytics', () => {
    const report = (input: object) =>
      youtubeAnalytics.execute(credential, {
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        ...input,
      });

    it('filters a report by the video and the traffic source', async () => {
      answer(
        Response.json({
          columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }],
        }),
      );
      expect(await report({ report: 'search_terms', videoId: ID })).toEqual({
        columns: ['insightTrafficSourceDetail', 'views'],
        rows: [],
      });
      expect(calls[1]?.url.host).toBe('youtubeanalytics.googleapis.com');
      expect(Object.fromEntries(calls[1]!.url.searchParams)).toEqual({
        ids: 'channel==MINE',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        filters: `video==${ID};insightTrafficSourceType==YT_SEARCH`,
        metrics: 'views,estimatedMinutesWatched',
        dimensions: 'insightTrafficSourceDetail',
        sort: '-views',
        maxResults: '25',
      });
    });

    it('names the top videos', async () => {
      answer(
        Response.json({ columnHeaders: [{ name: 'video' }], rows: [[ID]] }),
        Response.json({ items: [{ id: ID, snippet: { title: 'Demo' } }] }),
      );
      expect(await report({ report: 'top_videos' })).toMatchObject({ titles: { [ID]: 'Demo' } });
    });

    it('refuses a report without the video it needs', async () => {
      answer();
      await expect(report({ report: 'retention' })).rejects.toThrow('needs a videoId');
      await expect(report({ report: 'top_videos', videoId: ID })).rejects.toThrow('does not take');
      expect(calls).toEqual([]);
    });

    it('tells that the refresh token lacks the scope', async () => {
      const error = {
        message: 'Request had insufficient authentication scopes.',
        errors: [{ reason: 'insufficientPermissions' }],
      };
      answer(Response.json({ error }, { status: 403 }));
      await expect(report({ report: 'totals' })).rejects.toThrow('has to create a new one');
    });
  });

  it('rejects a credential only when Google refuses it', async () => {
    const check = (res: Response) => {
      fetchSpy.mockResolvedValueOnce(res);
      return verifyYouTube(credential, AbortSignal.timeout(1000));
    };
    expect(await check(Response.json({ access_token: 'at' }))).toBe('valid');
    expect(await check(Response.json({ error: 'invalid_grant' }, { status: 400 }))).toBe(
      'rejected',
    );
    expect(await check(Response.json({ error: 'invalid_client' }, { status: 401 }))).toBe(
      'rejected',
    );
    expect(await check(new Response('down', { status: 503 }))).toBe('unavailable');
  });
});
