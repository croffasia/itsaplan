import { describe, it, expect, mock } from 'bun:test';
import { PrivateAddressError, UrlNotAllowedError } from '@repo/net';

const pinnedFetch = mock(async (url: string, init?: { method?: string; body?: string }) => {
  if (init?.method !== 'GET') return Response.json({ id: 1 });
  return Response.json(url.endsWith('/draft_notes') ? [] : { diff_refs: { head_sha: 'h1' } });
});
mock.module('@repo/net', () => ({ pinnedFetch, PrivateAddressError, UrlNotAllowedError }));

const { escapeQuickActions } = await import('../client');
const { gitlab } = await import('..');

describe('gitlab quick actions', () => {
  it('posts every quick action but those of labels as text', () => {
    expect(escapeQuickActions('/merge')).toBe(' /merge');
    expect(escapeQuickActions('Done.\n/submit_review approve\r\n/Close  \nBye')).toBe(
      'Done.\n /submit_review approve\n /Close  \nBye',
    );
    expect(escapeQuickActions('ok\n\r/mer\rge')).toBe('ok\n /merge');
    const labels = '/label ~bug\n/labels ~bug\n/unlabel ~"to do"\n/remove_label ~a\n/relabel ~b';
    expect(escapeQuickActions(labels)).toBe(labels);
  });

  it('leaves other lines that start with a slash alone', () => {
    const text = '// a comment\n/* and\n/** another */\n/api/users answers 404\nuse /merge here';
    expect(escapeQuickActions(text)).toBe(text);
  });

  const text = 'Looks good\n/approve';
  const issue = { project: 'acme/widgets', issue: 4 };
  const mergeRequest = { project: 'acme/widgets', mergeRequest: 4 };
  const comments = [{ path: 'a.ts', newLine: 1, body: text }];

  it.each([
    ['gitlab_comment_issue', { ...issue, body: text }],
    ['gitlab_create_issue', { project: 'acme/widgets', title: 'Bug', body: text }],
    ['gitlab_update_issue', { ...issue, body: text }],
    ['gitlab_comment_merge_request', { ...mergeRequest, body: text }],
    ['gitlab_reply_merge_request_thread', { ...mergeRequest, thread: 'd1', body: text }],
    ['gitlab_review_merge_request', { ...mergeRequest, event: 'comment', body: text, comments }],
  ])('%s sends /approve as text', async (key, input) => {
    pinnedFetch.mockClear();
    const tool = gitlab.tools.find((one) => one.key === key)!;
    await tool.execute({ token: 'glpat-test' }, input);
    const sent = pinnedFetch.mock.calls.map(([, init]) => init?.body ?? '').join('\n');
    expect(sent).toContain('\\n /approve');
    expect(sent).not.toContain('\\n/approve');
  });
});
