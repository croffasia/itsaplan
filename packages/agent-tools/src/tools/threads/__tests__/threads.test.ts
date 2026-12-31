import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { z } from 'zod';
import type { CustomToolEntry } from '../../../types';
import { threads } from '..';
import { MEDIA_FIELDS, PENDING_REPLY_FIELDS, REPLY_FIELDS } from '../client';
import { threadsDelete } from '../delete';
import { threadsGetPost } from '../get-post';
import { threadsMediaInsights } from '../insights';
import { threadsManagePendingReply, threadsManageReply } from '../manage-reply';
import { threadsGetConversation, threadsListReplies, threadsPendingReplies } from '../replies';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { accessToken: 'threads-token' };
const ID = '17890000000000001';
const PUBLISH = 'me/threads?media_type=TEXT&text=post&auto_publish_text=true#';

// Each tool that puts a model-supplied id into the request path, with the other arguments it
// needs.
const idTools: [CustomToolEntry, string, Record<string, unknown>][] = [
  [threadsGetPost, 'mediaId', {}],
  [threadsDelete, 'mediaId', {}],
  [threadsMediaInsights, 'mediaId', {}],
  [threadsListReplies, 'mediaId', {}],
  [threadsGetConversation, 'mediaId', {}],
  [threadsPendingReplies, 'mediaId', {}],
  [threadsManageReply, 'replyId', { hide: true }],
  [threadsManagePendingReply, 'replyId', { approve: true }],
];

// Every field-list input of the integration.
const fieldInputs = threads.tools.flatMap((tool) =>
  Object.entries((tool.inputSchema as z.ZodObject).shape)
    .filter(([key]) => /fields$/i.test(key))
    .map(([key, schema]) => ({ tool: tool.key, key, schema: schema as z.ZodType })),
);

const notFieldLists = [
  'access_token',
  'id,access_token',
  'children{id,access_token}',
  'id&access_token=x',
  'id.limit(1)',
  'id{',
  'id}',
  'id,,text',
  'access\n_token',
  '',
];

const notIds = ['me', PUBLISH, `${ID}?hide=true`, `${ID}#`, `${ID}/replies`, ''];

describe('threads', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('keeps the token of a paging link out of the answer', async () => {
    const link = (token: string) =>
      `https://graph.threads.net/v1.0/${ID}/replies?access_token=${token}&after=c1`;
    fetchSpy.mockResolvedValue(
      Response.json({
        data: [],
        paging: { cursors: { after: 'c1' }, next: link('threads-token') },
      }),
    );
    expect(await threadsListReplies.execute(credential, { mediaId: ID })).toEqual({
      data: [],
      paging: { cursors: { after: 'c1' }, next: link('hidden') },
    });
  });

  it('refuses an id that is not a numeric media id', () => {
    for (const [tool, field, rest] of idTools) {
      for (const value of notIds) {
        const parsed = tool.inputSchema.safeParse({ ...rest, [field]: value });
        expect({ tool: tool.key, value, success: parsed.success }).toEqual({
          tool: tool.key,
          value,
          success: false,
        });
      }
      expect(tool.inputSchema.safeParse({ ...rest, [field]: ID }).success).toBe(true);
    }
  });

  it('hides a reply by posting to its own manage_reply edge', async () => {
    fetchSpy.mockResolvedValue(Response.json({ success: true }));
    const input = threadsManageReply.inputSchema.parse({ replyId: ID, hide: true }) as Record<
      string,
      unknown
    >;
    await threadsManageReply.execute(credential, input);

    const [url, init] = fetchSpy.mock.calls[0]!;
    const sent = new URL(String(url));
    expect((init as RequestInit).method).toBe('POST');
    expect(`${sent.origin}${sent.pathname}`).toBe(
      `https://graph.threads.net/v1.0/${ID}/manage_reply`,
    );
    expect(sent.searchParams.get('hide')).toBe('true');
  });

  // An approved call is replayed from its stored arguments without the schema.
  it('keeps an unchecked reply id inside its path segment', async () => {
    fetchSpy.mockResolvedValue(Response.json({ success: true }));
    await threadsManageReply.execute(credential, { replyId: PUBLISH, hide: false });

    const sent = new URL(String(fetchSpy.mock.calls[0]![0]));
    expect(sent.pathname).toBe(
      '/v1.0/me/threads%3Fmedia_type%3DTEXT%26text%3Dpost%26auto_publish_text%3Dtrue%23/manage_reply',
    );
    expect(sent.searchParams.get('media_type')).toBeNull();
    expect(sent.searchParams.get('auto_publish_text')).toBeNull();
  });

  // The API reads reverse=true, its default, as newest first, and approve=false as
  // ignore, which a later approve can undo.
  it('describes the reply order and the pending reply actions as the API applies them', () => {
    for (const tool of [threadsListReplies, threadsGetConversation, threadsPendingReplies]) {
      const reverse = (tool.inputSchema as z.ZodObject).shape.reverse as z.ZodType;
      expect({ tool: tool.key, reverse: reverse.description }).toEqual({
        tool: tool.key,
        reverse: 'true (default) for newest-first, false for oldest-first.',
      });
    }
    const { approve } = (threadsManagePendingReply.inputSchema as z.ZodObject).shape;
    expect((approve as z.ZodType).description).toBe(
      'true to approve the pending reply, false to ignore it.',
    );
    expect(threadsManagePendingReply.description).toContain('can still be approved');
    expect(threadsPendingReplies.description).toContain('reply approvals on');
  });

  it('accepts the default field sets in every field list', () => {
    expect(fieldInputs.length).toBeGreaterThan(0);
    const defaults = [
      MEDIA_FIELDS,
      REPLY_FIELDS,
      PENDING_REPLY_FIELDS,
      'id,username,name,threads_profile_picture_url,threads_biography,is_verified',
      'id,name,address,city,country,latitude,longitude,postal_code',
    ];
    for (const { tool, key, schema } of fieldInputs) {
      for (const value of defaults) {
        expect({ tool, key, value, success: schema.safeParse(value).success }).toEqual({
          tool,
          key,
          value,
          success: true,
        });
      }
    }
  });

  it('refuses a field list that names access_token or is not plain field names', () => {
    for (const { tool, key, schema } of fieldInputs) {
      for (const value of notFieldLists) {
        expect({ tool, key, value, success: schema.safeParse(value).success }).toEqual({
          tool,
          key,
          value,
          success: false,
        });
      }
    }
  });
});
