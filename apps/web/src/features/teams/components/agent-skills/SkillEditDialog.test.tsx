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

async function withEditor(
  fetch: (url: string, init?: RequestInit) => Promise<Response>,
  check: (client: QueryClient) => Promise<void>,
) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.assign(window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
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
    fetch,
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
  client.setQueryData(qk.workspaces, [{ id: 1, name: 'Studio' }]);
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
    await check(client);
  } finally {
    act(() => root.unmount());
    client.clear();
    window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

it('keeps a failed workspace skill read out of the editor until retry succeeds', async () => {
  const paths: string[] = [];
  await withEditor(
    async (url) => {
      paths.push(new URL(url).pathname);
      return paths.length === 1
        ? Response.json({ error: 'Unavailable' }, { status: 503 })
        : Response.json({ markdown: 'Existing instructions' });
    },
    async () => {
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
    },
  );
});

async function saveInstructions() {
  const editor = document.querySelector('textarea')!;
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )!.set!;
  act(() => {
    setter.call(editor, 'Updated rules');
    editor.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const save = [...document.querySelectorAll('button')].find((b) => b.textContent === common.save)!;
  assert.equal(save.disabled, false);
  await act(async () => save.click());
}

it('saves markdown without reverting a name or description refreshed after opening', async () => {
  const latest = { ...skill, name: 'New triage', description: 'Assign reviewers' };
  const patches: unknown[] = [];
  await withEditor(
    async (url, init) => {
      if (init?.method === 'PATCH') patches.push(JSON.parse(String(init.body)));
      return Response.json(
        url.endsWith('/markdown') ? { markdown: 'Existing instructions' } : latest,
      );
    },
    async (client) => {
      await act(async () => {
        await client.invalidateQueries({ queryKey: qk.agentSkill(library, skill.id) });
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      await saveInstructions();
      assert.deepEqual(patches, [{ markdown: 'Updated rules' }]);
      const inputs = Array.from(
        document.querySelectorAll<HTMLInputElement>('input[data-slot="input"]'),
      );
      assert.deepEqual(
        inputs.map((input) => input.value),
        [latest.name, latest.description],
      );
    },
  );
});

it('locks editing while a save is pending and keeps the draft on failure', async () => {
  const pending = Promise.withResolvers<Response>();
  await withEditor(
    async (_, init) =>
      init?.method === 'PATCH'
        ? pending.promise
        : Response.json({ markdown: 'Existing instructions' }),
    async () => {
      await saveInstructions();
      const editor = document.querySelector('textarea')!;
      assert.equal(editor.disabled, true);
      assert.equal(document.querySelector('input[type="file"]'), null);
      for (const input of document.querySelectorAll('input')) assert.equal(input.disabled, true);
      await act(async () => {
        pending.resolve(Response.json({ error: 'Unavailable' }, { status: 503 }));
      });
      assert.equal(editor.disabled, false);
      assert.equal(editor.value, 'Updated rules');
      assert.ok(document.querySelector('input[type="file"]'));
    },
  );
});
