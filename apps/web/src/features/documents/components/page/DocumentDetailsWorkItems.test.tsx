import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import common from '../../../../../messages/en/common.json';
import documents from '../../../../../messages/en/documents.json';
import issue from '../../../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'localStorage',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const projects = [
  { id: 1, teamId: 10, ref: 'mkt.WEB', workspaceSlug: 'acme' },
  { id: 2, teamId: 20, ref: 'eng.OPS', workspaceSlug: 'acme' },
  { id: 3, teamId: 20, ref: 'eng.API', workspaceSlug: 'acme' },
  { id: 4, teamId: 30, ref: 'lab.RND', workspaceSlug: 'other' },
];

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let searches: URL[];
let descriptors: Map<string, PropertyDescriptor | undefined>;

// Opens the picker of a page in the given Docs, types a term into it and waits for the hit.
async function searchFrom(spaceKey: string) {
  const { default: DocumentDetailsWorkItems } = await import('./DocumentDetailsWorkItems');
  await act(async () =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            messages={{ common, documents, issue }}
            timeZone="UTC"
          >
            <DocumentDetailsWorkItems spaceKey={spaceKey} documentId={5} canLink />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </PathParamsContext.Provider>,
    ),
  );
  const open = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === documents.linkWorkItem.add,
  )!;
  await act(async () => open.click());
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, 'launch');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  for (let i = 0; i < 200 && !document.querySelector('[cmdk-item]'); i++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  assert.equal(document.querySelector('[cmdk-item]')?.textContent, 'Launch planOPS-1');
}

beforeEach(async () => {
  descriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/acme',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  searches = [];
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    fetch: {
      configurable: true,
      value: async (input: string | URL) => {
        const url = new URL(String(input));
        if (url.pathname === '/projects') return Response.json(projects);
        if (url.pathname !== '/issues/search') return Response.json([]);
        searches.push(url);
        return Response.json([
          { id: 7, identifier: 'OPS-1', title: 'Launch plan', projectRef: 'eng.OPS' },
        ]);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const searchedProjects = () => searches.map((url) => url.searchParams.get('projectIds'));

it("searches only the team's projects from a page of a team", async () => {
  await searchFrom('team:20');
  assert.deepEqual(searchedProjects(), ['2,3']);
});

it('searches every project of the workspace from a page of the workspace', async () => {
  await searchFrom('workspace:1');
  assert.deepEqual(searchedProjects(), ['1,2,3']);
});
