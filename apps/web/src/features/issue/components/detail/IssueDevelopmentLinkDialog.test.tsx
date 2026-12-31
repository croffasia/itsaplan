import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';

// The search is sent to the API, which reads on through the host's pages.

const pullRequest = {
  number: 7,
  title: 'Fix login',
  url: null,
  state: 'open',
  draft: false,
  sourceBranch: 'fix/login',
  targetBranch: 'main',
  headSha: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  linked: false,
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let nextPage: number | null;

const text = () => document.body.textContent ?? '';

async function waitFor(shown: string) {
  for (let i = 0; i < 100 && !text().includes(shown); i++)
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  assert.ok(text().includes(shown));
}

async function search(value: string) {
  const input = document.querySelector('input')!;
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    DocumentFragment: dom.window.DocumentFragment,
    Element: dom.window.Element,
    Node: dom.window.Node,
    NodeFilter: dom.window.NodeFilter,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  nextPage = null;
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const { pathname, searchParams } = new URL(String(input));
    if (pathname === '/issues/5/development/repositories')
      return Response.json([
        { id: 3, provider: 'github', baseUrl: 'x', fullName: 'acme/site', webUrl: 'x' },
      ]);
    return Response.json({
      pullRequests: searchParams.get('search') === 'login' ? [pullRequest] : [],
      nextPage,
    });
  }) as typeof fetch;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const { default: IssueDevelopmentLinkDialog } = await import('./IssueDevelopmentLinkDialog');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, issue }}>
          <IssueDevelopmentLinkDialog issueId={5} open onOpenChange={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await waitFor(issue.development.noPullRequests);
});

afterEach(async () => {
  await act(() => root.unmount());
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('IssueDevelopmentLinkDialog', () => {
  it('finds a pull request the first page does not hold', async () => {
    await search('login');

    await waitFor('Fix login');
  });

  it('keeps the search within the length the API accepts', () => {
    assert.equal(document.querySelector('input')!.maxLength, 200);
  });

  it('does not say there are none while the host has more pages', async () => {
    nextPage = 11;

    await search('nothing');

    await waitFor(issue.development.loadMore);
    assert.equal(text().includes(issue.development.noPullRequests), false);
  });
});
