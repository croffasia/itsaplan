import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { qk } from '@/services/queryKeys';
import common from '../../../messages/en/common.json';
import shell from '../../../messages/en/shell.json';
import teams from '../../../messages/en/teams.json';

const globals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;

const workspace = (id: number, name: string, canCreateTeam: boolean) =>
  ({ id, name, slug: name.toLowerCase(), canCreateTeam, locked: false }) as WorkspaceSummary;

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    Element: { configurable: true, value: dom.window.Element },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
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

async function renderIndex(workspaces: WorkspaceSummary[]) {
  client.setQueryData(qk.teams, []);
  client.setQueryData(qk.workspaces, workspaces);
  const { default: ManageTeamsIndex } = await import('./ManageTeamsIndex');
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, shell, teams }} timeZone="UTC">
            <ManageTeamsIndex />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
}

const newTeam = () =>
  [...document.querySelectorAll('button')].find((button) =>
    button.textContent?.includes(teams.manage.newTeam),
  );

// The rails, and their create action, show from `lg` up and only for the first workspace.
it('offers New team at every width when only a later workspace allows it', async () => {
  await renderIndex([workspace(1, 'Alpha', false), workspace(2, 'Beta', true)]);

  assert.ok(newTeam());
  assert.ok(!newTeam()!.classList.contains('lg:hidden'));
});

it('leaves New team to the rail on wide screens when the first workspace allows it', async () => {
  await renderIndex([workspace(1, 'Alpha', true), workspace(2, 'Beta', false)]);

  assert.ok(newTeam()!.classList.contains('lg:hidden'));
});
