import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Workspace } from '@/lib/api/endpoints/workspaces';
import teams from '../../../../../messages/en/teams.json';

// An admin, who may not change it, reads the limit in force: the owner's hint says 0 leaves the
// instance's ceiling, so the stored 0 is not "No limit" while there is one.

const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  client = new QueryClient();
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

// What an admin, who may not change it, reads as the limit.
async function shownLimit(maxConcurrentRuns: number, maxConcurrentRunsCap: number) {
  const { default: WorkspaceRunLimitSection } = await import('./WorkspaceRunLimitSection');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const workspace = { id: 1, role: 'admin', maxConcurrentRuns, maxConcurrentRunsCap } as Workspace;
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ teams }} timeZone="UTC">
          <WorkspaceRunLimitSection workspace={workspace} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  return document.querySelector('header > div:last-child')?.textContent;
}

describe('WorkspaceRunLimitSection', () => {
  it("shows the instance's ceiling to an admin when the workspace sets no limit", async () => {
    assert.equal(await shownLimit(0, 5), '5');
  });

  it("shows the workspace's own limit to an admin when it is the lower", async () => {
    assert.equal(await shownLimit(3, 5), '3');
  });

  it("shows the instance's ceiling to an admin when it is the lower", async () => {
    assert.equal(await shownLimit(8, 5), '5');
  });

  it('shows no limit to an admin when neither sets one', async () => {
    assert.equal(await shownLimit(0, 0), teams.workspace.runLimit.none);
  });
});
