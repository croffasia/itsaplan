import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { IssueActionItem } from './IssueActionsMenu';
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

// An action that confirms in place on its button runs its menuRun from the menu.
function items(): IssueActionItem[] {
  const pick = (name: string) => () => {
    picked.push(name);
  };
  return [
    { key: 'link', label: 'Copy short link', icon: null, run: pick('link') },
    {
      key: 'prompt',
      label: 'Copy Prompt',
      icon: null,
      run: pick('prompt'),
      menuRun: pick('prompt from the menu'),
    },
    { key: 'delete', label: 'Delete issue', icon: null, run: pick('delete'), destructive: true },
  ];
}

async function render() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.workspaces, [{ id: 1, slug: 'acme', name: 'Acme', locked: false }]);
  client.setQueryData(qk.accountPreferences, {});
  client.setQueryData(qk.favorites(1), []);
  const { default: IssueActionsMenu } = await import('./IssueActionsMenu');
  await act(async () =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ issue, common }} timeZone="UTC">
            <IssueActionsMenu issueId={5} items={items()} size="icon-xs" />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </PathParamsContext.Provider>,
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
  it('lists the favorite, then the actions in their order', async () => {
    await render();

    const list = await menuItems();
    assert.deepEqual(labels(list), [
      issue.favorite.add,
      'Copy short link',
      'Copy Prompt',
      'Delete issue',
    ]);
    assert.equal(list.at(-1)!.dataset.variant, 'destructive');
  });

  it('runs the menu handler of an action that has one', async () => {
    await render();

    const list = await menuItems();
    await act(async () => list[2].click());
    assert.deepEqual(picked, ['prompt from the menu']);
  });

  it('adds the issue to the favorites', async () => {
    await render();

    const [favorite] = await menuItems();
    await act(async () => favorite.click());
    await settle();
    assert.deepEqual(
      requests.filter((request) => request.method !== 'GET'),
      [{ url: 'https://api.test/issues/5/favorite', method: 'PUT' }],
    );
  });
});
