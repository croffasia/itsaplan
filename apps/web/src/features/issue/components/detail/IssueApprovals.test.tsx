import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import approvals from '../../../../../messages/en/approvals.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'localStorage',
  'IS_REACT_ACT_ENVIRONMENT',
  'fetch',
] as const;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;

// The first page of the issue's requests holds only one the reader cannot open.
const answer = (url: string) => {
  if (url.includes('/agent-approvals/count?')) return { mine: 0, all: 2, total: 3 };
  if (url.includes('/agent-approvals?'))
    return { items: [{ id: 9, status: 'pending', canOpen: false }], nextCursor: 9 };
  return {};
};

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  // Closed, so the list itself, which needs the app router, is not drawn.
  dom.window.localStorage.setItem('issue-approvals-open', 'closed');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    navigator: { configurable: true, value: { userAgent: '' } },
    localStorage: { configurable: true, value: dom.window.localStorage },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: async (url: string) => Response.json(answer(String(url))) },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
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

it('counts the waiting requests the loaded page does not hold', async () => {
  const { default: IssueApprovals } = await import('./IssueApprovals');
  const { SyncProvider } = await import('@/context/syncContext');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ approvals }}>
          <SyncProvider>
            <IssueApprovals issueId={1} />
          </SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));

  assert.equal(document.querySelector('button')?.textContent, `${approvals.issueTitle}2`);
});
