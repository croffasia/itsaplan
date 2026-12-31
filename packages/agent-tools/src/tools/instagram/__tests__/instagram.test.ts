import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { z } from 'zod';
import type { CustomToolEntry } from '../../../types';
import { instagram } from '..';
import {
  instagramCreateComment,
  instagramDeleteComment,
  instagramGetComment,
  instagramHideComment,
  instagramListCommentReplies,
  instagramListComments,
  instagramReplyToComment,
} from '../comments';
import { instagramBusinessDiscovery } from '../discovery';
import { instagramHashtagRecentMedia, instagramHashtagTopMedia } from '../hashtags';
import { instagramMediaInsights } from '../insights';
import {
  instagramDeleteMedia,
  instagramGetMedia,
  instagramMediaChildren,
  instagramUpdateMedia,
} from '../media';
import {
  instagramGetMentionedComment,
  instagramGetMentionedMedia,
  instagramReplyToMention,
} from '../mentions';
import { instagramContainerStatus } from '../publishing';
import { verifyInstagram } from '../verify';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { accessToken: 'ig-token', igUserId: '17841400000000000' };
const ID = '17900000000000001';

// Each tool that puts a model-supplied id into the request path or a field expansion, with
// the other arguments it needs.
const idTools: [CustomToolEntry, string, Record<string, unknown>][] = [
  [instagramGetMedia, 'mediaId', {}],
  [instagramMediaChildren, 'mediaId', {}],
  [instagramUpdateMedia, 'mediaId', { commentEnabled: true }],
  [instagramDeleteMedia, 'mediaId', {}],
  [instagramMediaInsights, 'mediaId', { metric: 'reach' }],
  [instagramListComments, 'mediaId', {}],
  [instagramCreateComment, 'mediaId', { message: 'hi' }],
  [instagramGetComment, 'commentId', {}],
  [instagramListCommentReplies, 'commentId', {}],
  [instagramReplyToComment, 'commentId', { message: 'hi' }],
  [instagramHideComment, 'commentId', { hide: true }],
  [instagramDeleteComment, 'commentId', {}],
  [instagramHashtagTopMedia, 'hashtagId', {}],
  [instagramHashtagRecentMedia, 'hashtagId', {}],
  [instagramContainerStatus, 'containerId', {}],
  [instagramGetMentionedComment, 'commentId', {}],
  [instagramGetMentionedMedia, 'mediaId', {}],
];

// Every field-list input of the integration, with the default its description documents.
const fieldInputs = instagram.tools.flatMap((tool) =>
  Object.entries((tool.inputSchema as z.ZodObject).shape)
    .filter(([key]) => /fields$/i.test(key))
    .map(([key, schema]) => ({
      tool: tool.key,
      key,
      schema: schema as z.ZodType,
      documented: /Defaults?(?: to|:) ([a-z0-9_,{}]+)/.exec(schema.description ?? '')?.[1],
    })),
);

// A numeric Page id with one of these returns the Page access token, or asks for something
// other than a list of field names.
const notFieldLists = [
  'access_token',
  'id,access_token',
  'children{media_url,access_token}',
  'id,owner{access_token}',
  'id&access_token=x',
  'mentioned_comment.comment_id(1){id}',
  'id.limit(1)',
  'id{',
  'id}',
  'id,,name',
  'access\n_token',
  '{id}',
  '',
];

const notIds = ['me', 'me/accounts', `${ID}?method=delete&x=`, `${ID}#`, `${ID}/children`, ''];

describe('instagram', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('keeps the token of a paging link out of the answer', async () => {
    const link = (token: string) =>
      `https://graph.facebook.com/v25.0/${ID}/comments?access_token=${token}&after=c1`;
    fetchSpy.mockResolvedValue(
      Response.json({
        data: [{ replies: { paging: { next: link('ig-token') } } }],
        paging: { cursors: { after: 'c1' }, next: link('ig-token') },
      }),
    );
    expect(await instagramListComments.execute(credential, { mediaId: ID })).toEqual({
      data: [{ replies: { paging: { next: link('hidden') } } }],
      paging: { cursors: { after: 'c1' }, next: link('hidden') },
    });
  });

  it('deletes a comment, but not a post given as one', async () => {
    const methods = () => fetchSpy.mock.calls.map(([, init]) => init?.method);
    fetchSpy.mockResolvedValueOnce(Response.json({ hidden: false, id: ID }));
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true }));
    expect(await instagramDeleteComment.execute(credential, { commentId: ID })).toEqual({
      success: true,
    });
    expect(methods()).toEqual(['GET', 'DELETE']);

    fetchSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        { error: { message: '(#100) Tried accessing nonexisting field (hidden)' } },
        { status: 400 },
      ),
    );
    const post = instagramDeleteComment.execute(credential, { commentId: ID });
    await expect(post).rejects.toThrow('nonexisting field (hidden)');
    expect(methods()).toEqual(['GET']);
  });

  it('refuses an id that is not a numeric Graph id', () => {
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

  it('sends a numeric id as the node of the request', async () => {
    fetchSpy.mockResolvedValue(Response.json({ id: ID }));
    const input = instagramMediaChildren.inputSchema.parse({ mediaId: ID }) as Record<
      string,
      unknown
    >;
    await instagramMediaChildren.execute(credential, input);

    const url = new URL(String(fetchSpy.mock.calls[0]![0]));
    expect(`${url.origin}${url.pathname}`).toBe(`https://graph.facebook.com/v25.0/${ID}/children`);
    expect(url.searchParams.get('access_token')).toBe('ig-token');
  });

  // An approved call is replayed from its stored arguments without the schema.
  it('keeps an unchecked id inside its path segment', async () => {
    fetchSpy.mockResolvedValue(Response.json({ id: ID }));
    await instagramGetMedia.execute(credential, { mediaId: `${ID}?method=delete#` });

    const url = new URL(String(fetchSpy.mock.calls[0]![0]));
    expect(url.pathname).toBe(`/v25.0/${ID}%3Fmethod%3Ddelete%23`);
    expect(url.searchParams.get('method')).toBeNull();
    expect(url.hash).toBe('');
  });

  // The mentions edge needs media_id for a comment mention too.
  it('asks for the media id on every reply to a mention', async () => {
    const commentOnly = { message: 'thanks', commentId: ID };
    expect(instagramReplyToMention.inputSchema.safeParse(commentOnly).success).toBe(false);
    expect(instagramReplyToMention.description).toContain('Always provide mediaId');

    fetchSpy.mockResolvedValue(Response.json({ id: '1' }));
    await instagramReplyToMention.execute(credential, { ...commentOnly, mediaId: ID });
    const [url, init] = fetchSpy.mock.calls[0]!;
    const form = (init as RequestInit).body as URLSearchParams;
    expect(new URL(String(url)).pathname).toBe(`/v25.0/${credential.igUserId}/mentions`);
    expect(form.get('media_id')).toBe(ID);
    expect(form.get('comment_id')).toBe(ID);
  });

  it('accepts the documented default of every field list', () => {
    expect(fieldInputs.length).toBeGreaterThan(0);
    for (const { tool, key, schema, documented } of fieldInputs) {
      expect({ tool, key, documented: Boolean(documented) }).toEqual({
        tool,
        key,
        documented: true,
      });
      expect({ tool, key, success: schema.safeParse(documented).success }).toEqual({
        tool,
        key,
        success: true,
      });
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

  // The username and the cursor are written into the same field expansion as the field lists.
  it('refuses a discovery username or cursor that would leave its expansion', () => {
    const parse = (input: Record<string, unknown>) =>
      instagramBusinessDiscovery.inputSchema.safeParse(input).success;
    expect(parse({ username: 'some.user_1', after: 'QVFIUjBkX2Ftb3Vu-ZA==' })).toBe(true);
    expect(parse({ username: 'x){id},access_token,business_discovery.username(y' })).toBe(false);
    expect(parse({ username: 'some.user', after: 'x){access_token}' })).toBe(false);
  });

  describe('verify', () => {
    const check = (body: object, status = 200) => {
      fetchSpy.mockResolvedValue(Response.json(body, { status }));
      return verifyInstagram(credential, new AbortController().signal);
    };

    it('accepts an Instagram account', async () => {
      expect(await check({ media_count: 3, id: credential.igUserId })).toBe('valid');
      const url = new URL(String(fetchSpy.mock.calls[0]![0]));
      expect(url.pathname).toBe(`/v25.0/${credential.igUserId}`);
      expect(url.searchParams.get('fields')).toBe('media_count');
    });

    it('rejects a wrong token and the id of a person or a Page', async () => {
      expect(await check({ error: { code: 190 } }, 400)).toBe('rejected');
      expect(await check({ error: { code: 100 } }, 400)).toBe('rejected');
    });

    it('gives no verdict on an outage', async () => {
      expect(await check({ error: { code: 2 } }, 500)).toBe('unavailable');
    });
  });
});
