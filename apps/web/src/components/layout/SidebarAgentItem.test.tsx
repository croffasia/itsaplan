import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { HomeChatAgent } from '@/lib/api/endpoints/agents';
import type { ShellContext } from '@/context/shellContext';
import ShellProvider from '@/context/ShellProvider';
import { qk } from '@/services/queryKeys';
import teams from '../../../messages/en/teams.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MutationObserver',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const agent = { id: 7, teamId: 5, name: 'Triage', image: null } as HomeChatAgent;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let opened: string[];
let originals: Map<string, PropertyDescriptor | undefined>;

async function renderItem({ edit, canManage }: { edit: boolean; canManage: boolean }) {
  client.setQueryData(qk.team(5), { permissions: { ai_agents: { edit } } });
  client.setQueryData(qk.aiAgents(5), [{ id: 7, canManage }]);
  const { SidebarProvider } = await import('@/components/ui/sidebar');
  const { default: SidebarAgentItem } = await import('./SidebarAgentItem');
  const shell = {
    onChatWithAgent: (id: number) => opened.push(`chat ${id}`),
    onEditAgent: (teamId: number, id: number) => opened.push(`edit ${teamId}/${id}`),
  } as unknown as ShellContext;
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ teams }}>
          <ShellProvider value={shell}>
            <SidebarProvider>
              <SidebarAgentItem agent={agent} />
            </SidebarProvider>
          </ShellProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

const gear = () => document.querySelector<HTMLElement>(`button[aria-label="${teams.agents.edit}"]`);

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  opened = [];
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.assign(dom.window, {
    __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  for (const name of replacedGlobals) {
    if (name in dom.window)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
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

describe('SidebarAgentItem', () => {
  it('opens the editor from the gear and the chat from the row', async () => {
    await renderItem({ edit: true, canManage: true });

    await act(async () => gear()!.click());
    assert.deepEqual(opened, ['edit 5/7']);

    const row = [...document.querySelectorAll('button')].find((one) => one !== gear())!;
    await act(async () => row.click());
    assert.deepEqual(opened, ['edit 5/7', 'chat 7']);
  });

  it('has no gear for whoever may not edit the agent', async () => {
    await renderItem({ edit: false, canManage: true });
    assert.equal(gear(), null);

    await renderItem({ edit: true, canManage: false });
    assert.equal(gear(), null);
  });
});
