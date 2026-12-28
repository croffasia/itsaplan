import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AgentSkill } from '@/lib/api/endpoints/agentSkills';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

it('keeps a failed workspace skill read out of the editor until retry succeeds', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.assign(window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  const library = { workspaceId: 1 };
  const skill: AgentSkill = {
    ...library,
    id: 2,
    teamId: null,
    name: 'Triage',
    description: 'Sort issues',
    source: 'inline',
    sourceUrl: null,
    files: [],
    createdAt: '2026-01-01T00:00:00Z',
  };
  const paths: string[] = [];
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    MutationObserver: window.MutationObserver,
    NodeFilter: window.NodeFilter,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url: string) => {
      paths.push(new URL(url).pathname);
      return paths.length === 1
        ? Response.json({ error: 'Unavailable' }, { status: 503 })
        : Response.json({ markdown: 'Existing instructions' });
    },
  };
  const originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(qk.agentSkill(library, skill.id), skill);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  try {
    const { SkillEditDialog } = await import('./SkillEditDialog');
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
            <SkillEditDialog library={library} skill={skill} canEdit onClose={() => {}} />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    assert.equal(document.querySelector('textarea'), null);
    const retry = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === common.loadFailed.retry,
    );
    assert.ok(retry);
    await act(async () => {
      retry.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const path = '/workspaces/1/agent-skills/2/markdown';
    assert.deepEqual(paths, [path, path]);
    const editor = document.querySelector('textarea');
    assert.ok(editor);
    assert.equal(editor.value, 'Existing instructions');
    assert.equal(editor.disabled, false);
  } finally {
    act(() => root.unmount());
    client.clear();
    window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
