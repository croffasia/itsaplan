import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { IssueDocumentLink } from '@/lib/api/endpoints/documents';
import common from '../../../messages/en/common.json';
import issue from '../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLAnchorElement',
  'Node',
  'Element',
  'SVGElement',
  'Event',
  'MouseEvent',
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const page: IssueDocumentLink = {
  documentId: 7,
  workspaceId: 1,
  teamId: null,
  projectId: 3,
  title: 'Release plan',
  icon: null,
  isPrivate: false,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

let dom: JSDOM;
let root: Root;
let pushed: string[];
let client: QueryClient;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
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
  Object.defineProperties(globalThis, {
    // The projects and teams lists stay pending, so no query settles after the test.
    fetch: { configurable: true, value: () => new Promise(() => {}) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  pushed = [];
  client = new QueryClient();
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function show(onOpen: (link: IssueDocumentLink) => void) {
  const { default: DocumentLinkList } = await import('./DocumentLinkList');
  const router = { push: (href: string) => pushed.push(href), prefetch() {} };
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
            <DocumentLinkList
              namespace="issue.documents"
              projectKey="APP"
              links={{ isLoading: false, isError: false, data: [page], refetch: () => {} }}
              canUnlink={false}
              unlinkingId={null}
              onUnlink={() => {}}
              onOpen={onOpen}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    );
  });
}

// Whether the app took the click over. jsdom does not navigate, so the default action is
// cancelled once the app has seen the click.
async function click(init: MouseEventInit = {}) {
  let taken = false;
  document.addEventListener(
    'click',
    (e) => {
      taken = e.defaultPrevented;
      e.preventDefault();
    },
    { once: true },
  );
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => document.querySelector('a')!.dispatchEvent(event));
  return taken;
}

describe('DocumentLinkList', () => {
  it('hands a page to onOpen on a plain click', async () => {
    const opened: number[] = [];
    await show((link) => opened.push(link.documentId));

    assert.equal(await click(), true);
    assert.deepEqual(opened, [7]);
  });

  it('leaves a click with Ctrl or Cmd to the browser, which opens a new tab', async () => {
    const opened: number[] = [];
    await show((link) => opened.push(link.documentId));

    assert.equal(await click({ ctrlKey: true }), false);
    assert.equal(await click({ metaKey: true }), false);
    assert.deepEqual(opened, []);
    assert.deepEqual(pushed, []);
  });
});
