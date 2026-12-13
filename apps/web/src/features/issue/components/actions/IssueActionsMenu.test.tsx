import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ActionDef } from '@/lib/api/endpoints/actions';
import { qk } from '@/services/queryKeys';
import issue from '../../../../../messages/en/issue.json';
import common from '../../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'PointerEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let requests: { url: string; method: string }[];
let client: QueryClient;
let picked: string[];

const action = { id: 7, name: 'Send to QA', icon: null } as unknown as ActionDef;

// A reader gets no handler for what needs edit or delete rights.
async function render(member: boolean) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.favoriteIssues, []);
  const pick = (name: string) => () => {
    picked.push(name);
  };
  const { default: IssueActionsMenu } = await import('./IssueActionsMenu');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ issue, common }} timeZone="UTC">
          <IssueActionsMenu
            issueId={5}
            archived={false}
            shareLabel={issue.actionsBar.sharePublicly}
            actions={member ? [action] : []}
            size="icon-xs"
            onCopyLink={pick('link')}
            onCopyBranch={pick('branch')}
            onCopyPrompt={async () => pick('prompt')()}
            onApplyAction={(a) => picked.push(`action ${a.id}`)}
            onShare={member ? pick('share') : undefined}
            onArchive={member ? pick('archive') : undefined}
            onMove={member ? pick('move') : undefined}
            onDelete={member ? pick('delete') : undefined}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

// Opens the menu and returns its items.
async function menuItems(): Promise<HTMLElement[]> {
  const trigger = document.querySelector('button[aria-haspopup="menu"]')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

const labels = (items: HTMLElement[]) => items.map((i) => i.textContent ?? '');

// Lets the toggle and the refetch of the list after it run.
async function settle() {
  await act(async () => {
    do {
      await new Promise((resolve) => setTimeout(resolve, 5));
    } while (client.isMutating() > 0 || client.isFetching() > 0);
  });
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  requests = [];
  picked = [];
  Object.defineProperties(globalThis, {
    fetch: {
      configurable: true,
      value: (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        requests.push({ url, method });
        return Promise.resolve(
          method === 'GET' ? Response.json([]) : new Response(null, { status: 204 }),
        );
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('IssueActionsMenu', () => {
  it('offers a reader the favorite and the copy actions only', async () => {
    await render(false);

    assert.deepEqual(labels(await menuItems()), [
      issue.favorite.add,
      issue.actionsBar.copyShortLink,
      issue.actionsBar.copyBranch,
      issue.actionsBar.copyPrompt,
    ]);
  });

  it('offers a member every action and runs the one picked', async () => {
    await render(true);

    const items = await menuItems();
    assert.deepEqual(labels(items).slice(4), [
      issue.actionsBar.sharePublicly,
      action.name,
      issue.actionsBar.archive,
      issue.actionsBar.move,
      issue.actionsBar.delete,
    ]);
    await act(async () => items.at(-1)!.click());
    assert.deepEqual(picked, ['delete']);
  });

  it('adds the issue to the favorites', async () => {
    await render(false);

    const [favorite] = await menuItems();
    await act(async () => favorite.click());
    await settle();
    assert.equal(requests[0].method, 'PUT');
    assert.ok(requests[0].url.endsWith('/issues/5/favorite'));
  });
});
