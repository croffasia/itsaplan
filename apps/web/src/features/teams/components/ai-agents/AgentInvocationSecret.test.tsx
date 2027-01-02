import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import type { Permissions } from '@/lib/api/endpoints/roles';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import { AgentSectionProvider } from '../../context/agentSection';
import AgentInvocationSecret from './AgentInvocationSecret';

const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let reads: number;

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  reads = 0;
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async () => {
        reads += 1;
        return Response.json({ error: 'Unavailable' }, { status: 500 });
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

it('says the signing secret could not be loaded and reads it again on retry', async () => {
  const permissions = {} as Permissions['ai_agents'];
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
          <AgentSectionProvider teamId={1} permissions={permissions}>
            <AgentInvocationSecret agent={{ id: 2, name: 'Runner' } as AiAgent} />
          </AgentSectionProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();

  assert.ok(document.body.textContent?.includes(common.loadFailed.title));
  const retry = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === common.loadFailed.retry,
  );
  assert.ok(retry);
  await act(async () => retry.click());
  await settle();
  assert.equal(reads, 2);
});
