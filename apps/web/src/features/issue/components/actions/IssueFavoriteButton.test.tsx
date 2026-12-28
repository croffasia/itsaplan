import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { FavoriteEntry } from '@/lib/api/endpoints/favorites';
import { qk } from '@/services/queryKeys';
import issue from '../../../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'MouseEvent',
  'PointerEvent',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let requests: { url: string; method: string }[];
let client: QueryClient;

const favorite: FavoriteEntry = {
  type: 'favorite',
  id: 9,
  target: {
    kind: 'issue',
    id: 5,
    sequenceNumber: 5,
    identifier: 'P01-5',
    title: 'Release 2.4 regression',
    archived: false,
    stateType: 'started',
    color: '#f59e0b',
    projectRef: 'eng.P01',
  },
};

// The star reads the favorites of the workspace the page is in, which is Acme here.
async function renderButton(favorites: FavoriteEntry[]) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(qk.workspaces, [{ id: 1, slug: 'acme', name: 'Acme', locked: false }]);
  client.setQueryData(qk.accountPreferences, {});
  client.setQueryData(qk.favorites(1), favorites);
  const { default: IssueFavoriteButton } = await import('./IssueFavoriteButton');
  await act(async () =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ issue }} timeZone="UTC">
            <IssueFavoriteButton issueId={5} size="icon-sm" />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </PathParamsContext.Provider>,
    ),
  );
  return document.querySelector<HTMLButtonElement>('button')!;
}

const writes = () => requests.filter((request) => request.method !== 'GET');

// Lets the toggle, the refetch of the list and the render after them run.
async function settle() {
  await act(async () => {
    do {
      await new Promise((resolve) => setTimeout(resolve, 5));
    } while (client.isMutating() > 0 || client.isFetching() > 0);
  });
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  requests = [];
  Object.defineProperties(globalThis, {
    fetch: {
      configurable: true,
      value: (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        requests.push({ url, method });
        // The list is read again after the toggle.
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
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('IssueFavoriteButton', () => {
  it('adds an issue that is not among the favorites', async () => {
    const button = await renderButton([]);
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(button.getAttribute('aria-label'), issue.favorite.add);

    await act(async () => button.click());
    await settle();
    assert.deepEqual(writes(), [{ url: 'https://api.test/issues/5/favorite', method: 'PUT' }]);
  });

  it('removes an issue that is among the favorites', async () => {
    const button = await renderButton([favorite]);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(button.getAttribute('aria-label'), issue.favorite.remove);

    await act(async () => button.click());
    await settle();
    assert.deepEqual(writes(), [{ url: 'https://api.test/issues/5/favorite', method: 'DELETE' }]);
  });
});
