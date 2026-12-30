import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import approvals from '../../../../../messages/en/approvals.json';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import { ProjectAccessCtx } from '@/context/shellContext';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { PermissionResource } from '@/lib/api/endpoints/roles';
import ActivityItemList from './ActivityItemList';
import type { ComposerContext } from './CommentComposer';

const comment = (id: number, internal: boolean, replyToId: number | null = null): FeedItem => ({
  id,
  issueId: 1,
  kind: 'comment',
  replyToId,
  actorUserId: null,
  actorName: `Author ${id}`,
  actorSource: null,
  body: `Text ${id}`,
  internal,
  action: null,
  payload: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  editedAt: null,
  reactions: [],
  repositoryComment: null,
});

// The comments on each panel, and how many headings tell that they are internal.
function panels(items: FeedItem[]) {
  const document = render(items);
  const ids = (parent: ParentNode) =>
    [...parent.querySelectorAll('[id^="feed-item-"]')].map((el) => Number(el.id.split('-').pop()));
  assert.equal(ids(document).length, items.length);
  return {
    groups: [...document.querySelectorAll('[role="group"]')].map(ids),
    headings: [...document.querySelectorAll('p')].filter(
      (p) => p.textContent === issue.comments.internalDiscussion,
    ).length,
  };
}

// The ids of the comments a member who may create `resources` is offered to reply to.
function answerable(items: FeedItem[], resources: PermissionResource[]) {
  const document = render(items, {
    composer: {
      issueId: 1,
      projectKey: 'MKT',
      userId: 'me',
      authorName: 'Me',
      authorImage: null,
      repositoryIssue: null,
    },
    access: {
      viewer: { role: 'member' },
      permissions: Object.fromEntries(resources.map((one) => [one, { create: true }])),
    } as never,
  });
  return items
    .map(({ id }) => id)
    .filter((id) =>
      [...document.querySelectorAll(`#feed-item-${id} button`)].some(
        (button) => button.textContent === issue.comments.reply,
      ),
    );
}

function render(
  items: FeedItem[],
  { composer, access = null }: { composer?: ComposerContext; access?: ProjectScaffold | null } = {},
) {
  const html = renderToStaticMarkup(
    <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale="en"
          messages={{ approvals, common, issue }}
          timeZone="UTC"
          now={new Date('2026-01-02T00:00:00.000Z')}
        >
          <SyncProvider>
            <RelativeTimeProvider>
              <ProjectAccessCtx.Provider value={access}>
                <ActivityItemList items={items} imageByUserId={new Map()} composer={composer} />
              </ProjectAccessCtx.Provider>
            </RelativeTimeProvider>
          </SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
  return new JSDOM(html).window.document;
}

describe('ActivityItemList', () => {
  it('puts the internal answers to a comment for everyone on one panel, without the public ones', () => {
    const items = [
      comment(1, false),
      comment(2, true, 1),
      comment(3, true, 2),
      comment(4, true, 1),
      comment(5, false, 1),
      comment(6, true, 5),
    ];
    assert.deepEqual(panels(items), { groups: [[2, 3, 4], [6]], headings: 2 });
  });

  it('starts another panel for an internal answer to a comment further out', () => {
    const items = [
      comment(1, false),
      comment(2, false, 1),
      comment(3, true, 2),
      comment(4, true, 1),
    ];
    assert.deepEqual(panels(items), { groups: [[3], [4]], headings: 2 });
  });

  it('joins internal threads in a row under one heading', () => {
    const items = [
      comment(1, true),
      comment(2, true, 1),
      comment(3, true),
      comment(4, false),
      comment(5, true),
    ];
    assert.deepEqual(panels(items), { groups: [[1, 2], [3], [5]], headings: 2 });
  });

  it('offers a reply only where the member may write one', () => {
    const items = [comment(1, false), comment(2, true)];
    assert.deepEqual(answerable(items, []), []);
    assert.deepEqual(answerable(items, ['comments']), [1]);
    assert.deepEqual(answerable(items, ['internal_comments']), [1, 2]);
  });
});
