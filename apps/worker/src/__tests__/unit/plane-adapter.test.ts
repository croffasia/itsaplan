import { describe, it, expect } from 'bun:test';
import type { PinnedRequestInit } from '@repo/net';
import {
  PlaneReader,
  normalizeStateCategory,
  nextPageCursor,
  rateLimitBackoffMs,
  htmlToMarkdown,
} from '../../plane-adapter';
import { ImportLogBuffer } from '../../import-log';
import { SourceRateLimitedError } from '../../reader';

describe('normalizeStateCategory', () => {
  it("maps the British-spelled cancelled to itsaplan's canceled", () => {
    expect(normalizeStateCategory('cancelled')).toBe('canceled');
  });

  it('falls back triage to backlog, which itsaplan has no equivalent for', () => {
    expect(normalizeStateCategory('triage')).toBe('backlog');
  });

  it('passes the shared categories through unchanged', () => {
    expect(normalizeStateCategory('backlog')).toBe('backlog');
    expect(normalizeStateCategory('unstarted')).toBe('unstarted');
    expect(normalizeStateCategory('started')).toBe('started');
    expect(normalizeStateCategory('completed')).toBe('completed');
  });

  it('falls back an unknown group to backlog rather than throwing', () => {
    expect(normalizeStateCategory('something-new')).toBe('backlog');
  });
});

describe('nextPageCursor', () => {
  it('returns null once next_page_results is false, regardless of the cursor string', () => {
    expect(nextPageCursor('100:4:300', false)).toBeNull();
  });

  it('returns the exact next_cursor string when another page remains', () => {
    expect(nextPageCursor('100:3:200', true)).toBe('100:3:200');
  });

  it('returns null on the first page with no results at all', () => {
    expect(nextPageCursor(null, false)).toBeNull();
  });
});

describe('rateLimitBackoffMs', () => {
  it('honors Retry-After over everything else', () => {
    const ms = rateLimitBackoffMs({
      status: 429,
      remaining: '5',
      resetEpochSec: null,
      retryAfterSec: '30',
    });
    expect(ms).toBe(30_000);
  });

  it('falls back to a minute on a 429 with no Retry-After', () => {
    const ms = rateLimitBackoffMs({
      status: 429,
      remaining: '5',
      resetEpochSec: null,
      retryAfterSec: null,
    });
    expect(ms).toBe(60_000);
  });

  it('backs off until x-ratelimit-reset when remaining hits zero', () => {
    const nowMs = 1_000_000;
    const resetEpochSec = String(nowMs / 1000 + 45);
    const ms = rateLimitBackoffMs(
      { status: 200, remaining: '0', resetEpochSec, retryAfterSec: null },
      nowMs,
    );
    expect(ms).toBe(45_000);
  });

  it('does not back off on a normal response with remaining hits left', () => {
    const ms = rateLimitBackoffMs({
      status: 200,
      remaining: '59',
      resetEpochSec: null,
      retryAfterSec: null,
    });
    expect(ms).toBeNull();
  });
});

describe('htmlToMarkdown', () => {
  it('converts a paragraph', () => {
    expect(htmlToMarkdown('<p>Hello world</p>')).toBe('Hello world');
  });

  it('converts bold, italic and inline code', () => {
    expect(htmlToMarkdown('<p><strong>bold</strong> <em>italic</em> <code>x = 1</code></p>')).toBe(
      '**bold** *italic* `x = 1`',
    );
  });

  it('converts a fenced code block without mangling its contents', () => {
    const html = '<pre><code>const x = 1;\nconst y = 2;</code></pre>';
    expect(htmlToMarkdown(html)).toBe('```\nconst x = 1;\nconst y = 2;\n```');
  });

  it('keeps the angle brackets and entities of a code block, and the text between two blocks', () => {
    const html =
      '<pre><code>for (i = 0; i &lt; n; i++) log("&amp;amp;");</code></pre>' +
      '<p>Deploy on Friday.</p>' +
      '<pre><code class="language-sh">ls &gt; files.txt</code></pre>';
    expect(htmlToMarkdown(html)).toBe(
      '```\nfor (i = 0; i < n; i++) log("&amp;");\n```\n\nDeploy on Friday.\n\n```\nls > files.txt\n```',
    );
  });

  it('keeps the angle brackets of text encoded and decodes them in inline code', () => {
    expect(
      htmlToMarkdown('<p>Array&lt;string&gt; and <code>a &lt; b &amp;&amp; c</code></p>'),
    ).toBe('Array&lt;string&gt; and `a < b && c`');
  });

  it('converts a link', () => {
    expect(htmlToMarkdown('<p><a href="https://example.com">example</a></p>')).toBe(
      '[example](https://example.com)',
    );
  });

  it('converts an unordered list', () => {
    expect(htmlToMarkdown('<ul><li>one</li><li>two</li></ul>')).toBe('- one\n- two');
  });

  it('converts a Tiptap task list using data-checked', () => {
    const html =
      '<ul data-type="taskList"><li data-checked="true">done</li><li data-checked="false">todo</li></ul>';
    expect(htmlToMarkdown(html)).toBe('- [x] done\n- [ ] todo');
  });

  it('converts a heading', () => {
    expect(htmlToMarkdown('<h2>Section</h2>')).toBe('## Section');
  });

  it('decodes HTML entities', () => {
    expect(htmlToMarkdown('<p>Tom &amp; Jerry, a &quot;classic&quot;&nbsp;show</p>')).toBe(
      'Tom & Jerry, a "classic" show',
    );
  });

  it('strips nested tag fragments', () => {
    expect(htmlToMarkdown('<p><scr<script>ipt>x</p>')).not.toMatch(/<script/i);
  });

  it('decodes entities once', () => {
    expect(htmlToMarkdown('<p>&amp;lt;b&amp;gt;</p>')).toBe('&lt;b&gt;');
  });

  it('returns an empty string for empty input', () => {
    expect(htmlToMarkdown('')).toBe('');
  });
});

interface SentRequest {
  url: string;
  init: PinnedRequestInit | undefined;
}

function readerAnswering(
  response: Response,
  sent: SentRequest[] = [],
  baseUrl = 'https://plane.example.test/',
): PlaneReader {
  const credential = { baseUrl, workspaceSlug: 'acme', apiKey: 'plane-api-key' };
  return new PlaneReader(credential, 'project-1', async (url, init) => {
    sent.push({ url, init });
    return response;
  });
}

describe('PlaneReader', () => {
  it("names the project and links its work items in Plane's app", async () => {
    const sent: SentRequest[] = [];
    const reader = readerAnswering(Response.json({ id: 'project-1', name: 'Website' }), sent);
    expect(await reader.describeSource()).toEqual({
      name: 'Website',
      url: 'https://plane.example.test/acme/projects/project-1/issues/',
    });
    expect(sent[0]!.url).toBe(
      'https://plane.example.test/api/v1/workspaces/acme/projects/project-1/',
    );
  });

  it("links a Plane Cloud project in the cloud's app, not its API host", async () => {
    const reader = readerAnswering(
      Response.json({ id: 'project-1', name: 'Website' }),
      [],
      'https://api.plane.so',
    );
    expect((await reader.describeSource()).url).toBe(
      'https://app.plane.so/acme/projects/project-1/issues/',
    );
  });

  it('sends the API key to the project-scoped Plane endpoint', async () => {
    const sent: SentRequest[] = [];
    const reader = readerAnswering(
      Response.json({ results: [], next_cursor: null, next_page_results: false }),
      sent,
    );
    expect(await reader.listStates()).toEqual([]);
    expect(sent).toEqual([
      {
        url: 'https://plane.example.test/api/v1/workspaces/acme/projects/project-1/states/',
        init: {
          headers: { 'X-Api-Key': 'plane-api-key' },
          timeoutMs: 15_000,
          maxBytes: 64 * 1024 * 1024,
        },
      },
    ]);
  });

  it('reads every page of states, labels, cycles and comments, including replies across pages', async () => {
    const credential = {
      baseUrl: 'https://plane.example.test',
      workspaceSlug: 'acme',
      apiKey: 'key',
    };
    const root = 'https://plane.example.test/api/v1/workspaces/acme/projects/project-1';
    const reader = new PlaneReader(credential, 'project-1', async (url, init) => {
      expect(init?.headers).toEqual({ 'X-Api-Key': 'key' });
      if (url === `${root}/`) return Response.json({ timezone: 'UTC' });
      if (url === `${root}/members/`) return Response.json([{ id: 'u', email: 'u@example.test' }]);
      const [path, query] = url.split('?');
      const second = query !== undefined;
      if (second) expect(query).toBe('cursor=100%3A1%3A0%26sort%3Dx');
      const id = second ? '2' : '1';
      const date = '2026-01-01T00:00:00Z';
      const rows: Record<string, unknown> = {
        '/states/': { id, name: id, group: 'completed' },
        '/labels/': { id, name: id },
        '/cycles/': { id, name: id, start_date: date, end_date: date },
        '/work-items/w1/comments/': {
          id,
          comment_html: '<p>Hi</p>',
          created_by: 'u',
          created_at: date,
          reply_to_comment: second ? '1' : null,
        },
      };
      return Response.json({
        results: [rows[path!.slice(root.length)]],
        next_page_results: !second,
        next_cursor: '100:1:0&sort=x',
      });
    });
    const ids = (rows: { sourceId: string }[]) => rows.map((row) => row.sourceId);
    expect(ids(await reader.listStates())).toEqual(['1', '2']);
    expect(ids(await reader.listLabels())).toEqual(['1', '2']);
    expect(ids(await reader.listCycles())).toEqual(['1', '2']);
    const comments = await reader.listIssueComments('w1');
    expect(ids(comments)).toEqual(['1', '2']);
    expect(comments[1]).toMatchObject({ replyToSourceId: '1', authorEmail: 'u@example.test' });
  });

  it('fails a list instead of dropping pages or looping on a bad next cursor', async () => {
    for (const cursor of [null, 'again']) {
      let calls = 0;
      const reader = new PlaneReader(
        { baseUrl: 'https://plane.example.test', workspaceSlug: 'acme', apiKey: 'key' },
        'project-1',
        async () => {
          if (++calls > 2) throw new Error('unexpected request');
          return Response.json({ results: [], next_page_results: true, next_cursor: cursor });
        },
      );
      await expect(reader.listLabels()).rejects.toThrow('cursor');
    }
  });

  it('throws the source-neutral rate-limit error on a 429', async () => {
    const reader = readerAnswering(
      new Response('', { status: 429, headers: { 'retry-after': '30' } }),
    );
    const error = await reader.listStates().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SourceRateLimitedError);
    expect((error as SourceRateLimitedError).retryAfterMs).toBe(30_000);
    expect((error as Error).message).toBe('Plane rate limit reached');
  });

  it('throws it when the remaining budget reaches zero on a 200', async () => {
    const reader = readerAnswering(
      Response.json(
        { results: [], next_cursor: null, next_page_results: false },
        { headers: { 'x-ratelimit-remaining': '0' } },
      ),
    );
    await expect(reader.listStates()).rejects.toBeInstanceOf(SourceRateLimitedError);
  });

  it('resolves an attachment to the redirect target, with no Plane credential attached', async () => {
    const sent: SentRequest[] = [];
    const target = 'https://s3.example.test/bucket/report.pdf?X-Amz-Signature=abc';
    const reader = readerAnswering(
      new Response(null, { status: 302, headers: { location: target } }),
      sent,
    );
    expect(await reader.resolveAttachmentDownload('issue-1', 'att-1')).toStrictEqual({
      url: target,
    });
    expect(sent[0]!.url).toBe(
      'https://plane.example.test/api/v1/workspaces/acme/projects/project-1/work-items/issue-1/attachments/att-1/',
    );
  });

  it('reads the priority "none" as no priority', async () => {
    const item = { id: 'w1', sequence_id: 1, name: 'One', description_html: '' };
    const priorityOf = async (priority: string) =>
      (await readerAnswering(Response.json({ ...item, priority })).getIssue('w1')).priority;
    expect(await priorityOf('none')).toBeNull();
    expect(await priorityOf('high')).toBe('high');
  });

  it('makes the blocking work item the source of a link, whichever side lists it', async () => {
    const reader = readerAnswering(Response.json({ blocking: ['w2'], blocked_by: ['w3'] }));
    expect(await reader.listIssueRelations('w1')).toEqual([
      { kind: 'blocks', sourceIssueSourceId: 'w1', targetIssueSourceId: 'w2' },
      { kind: 'blocks', sourceIssueSourceId: 'w3', targetIssueSourceId: 'w1' },
    ]);
  });

  it('names the read Plane answered 404 to', async () => {
    const reader = readerAnswering(new Response('', { status: 404 }));
    await expect(reader.listIssueRelations('issue-1')).rejects.toThrow(
      'Plane request failed: GET /work-items/issue-1/relations/ -> HTTP 404',
    );
  });

  it('logs what it leaves out: an undated cycle, a scheduling relation, extra assignees, a former member', async () => {
    const byPath: Record<string, unknown> = {
      '/': { name: 'Rooms', timezone: 'Asia/Karachi' },
      '/cycles/': {
        results: [
          {
            id: 'c1',
            name: 'Sprint 1',
            start_date: '2026-01-04T19:00:01Z',
            end_date: '2026-01-18T18:59:00Z',
          },
          { id: 'c2', name: 'Someday', start_date: null, end_date: null },
        ],
        next_cursor: null,
        next_page_results: false,
      },
      '/work-items/': {
        results: [
          {
            id: 'w1',
            sequence_id: 1,
            name: 'One',
            description_html: '',
            assignees: [{ email: 'a@example.test' }, { email: 'b@example.test' }],
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 'w2',
            sequence_id: 2,
            name: 'Two',
            description_html: '',
            assignees: [{ email: 'a@example.test' }],
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
        next_cursor: null,
        next_page_results: false,
      },
      '/work-items/w1/relations/': {
        blocking: ['w2'],
        start_before: ['w2', 'w3'],
        finish_after: ['w4'],
      },
      '/work-items/w1/comments/': {
        results: [
          {
            id: 'm1',
            comment_html: '<p>Hi</p>',
            created_by: 'u1',
            created_at: '2026-01-02T00:00:00Z',
          },
          {
            id: 'm2',
            comment_html: '<p>Old</p>',
            created_by: 'gone',
            created_at: '2026-01-03T00:00:00Z',
          },
        ],
        next_cursor: null,
        next_page_results: false,
      },
      '/members/': [{ id: 'u1', email: 'a@example.test', display_name: 'Ada' }],
    };
    const log = new ImportLogBuffer();
    const credential = {
      baseUrl: 'https://plane.example.test/',
      workspaceSlug: 'acme',
      apiKey: 'k',
    };
    const reader = new PlaneReader(
      credential,
      'project-1',
      async (url) => {
        const path = new URL(url).pathname.replace(
          '/api/v1/workspaces/acme/projects/project-1',
          '',
        );
        return Response.json(byPath[path]);
      },
      log,
    );

    expect(await reader.listCycles()).toMatchObject([
      { name: 'Sprint 1', startDate: '2026-01-05', endDate: '2026-01-18' },
    ]);
    await reader.listCycles();
    expect((await reader.listIssues(null)).items.map((i) => i.assigneeEmail)).toEqual([
      'a@example.test',
      'a@example.test',
    ]);
    expect(await reader.listIssueRelations('w1')).toHaveLength(1);
    expect((await reader.listIssueComments('w1')).map((c) => c.authorName)).toEqual([
      'Ada',
      'Unknown',
    ]);
    expect(log.drain()).toEqual([
      {
        level: 'warn',
        message:
          'Cycle "Someday" has no start or end date in Plane: it is left out, and its work items come without a cycle.',
        count: 1,
        once: true,
      },
      {
        level: 'warn',
        message:
          'A work item has more than one assignee in Plane: the first is its assignee, the others are left out.',
        count: 1,
        once: false,
      },
      {
        level: 'warn',
        message: 'A "start before" relation is left out: this project has no such kind of link.',
        count: 2,
        once: false,
      },
      {
        level: 'warn',
        message:
          'The author of a comment is not a member of the Plane project: the comment comes in under "Unknown".',
        count: 1,
        once: false,
      },
    ]);
  });

  it('refuses an attachment resolve that did not redirect', async () => {
    const reader = readerAnswering(new Response('{}', { status: 200 }));
    await expect(reader.resolveAttachmentDownload('issue-1', 'att-1')).rejects.toThrow(
      'Plane attachment resolve did not redirect: GET /work-items/issue-1/attachments/att-1/ -> HTTP 200',
    );
  });
});
