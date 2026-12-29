import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Cycle, CycleSettings } from '@/lib/api/endpoints/cycles';
import type { Column } from '@/lib/api/endpoints/columns';
import cycles from '../../../../messages/en/cycles.json';
import common from '../../../../messages/en/common.json';
import display from '../../../../messages/en/display.json';
import CycleSettingsForm from './CycleSettingsForm';

it('saves project columns and team states separately and clears expired defaults', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://web.test' });
  const writes: [string, string, CycleSettings][] = [];
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    HTMLFormElement: dom.window.HTMLFormElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    DocumentFragment: dom.window.DocumentFragment,
    MutationObserver: dom.window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      writes.push([init.method!, new URL(url).pathname, body]);
      return Response.json(body);
    },
  };
  const originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  const initial: CycleSettings = {
    parallel: true,
    defaultCycleId: 3,
    columnIds: [4],
    states: [],
    rollover: 'selected',
  };
  const teamSettings: CycleSettings = { ...initial, columnIds: [], states: ['started'] };
  const render = (team: boolean, projectSettings = initial) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ cycles, common, display }} timeZone="UTC">
            <CycleSettingsForm
              key={String(team)}
              target={team ? { teamId: 1 } : { projectKey: 'org.OPS' }}
              columns={
                team
                  ? []
                  : ([
                      { id: 4, name: 'Review' },
                      { id: 5, name: 'QA' },
                    ] as Column[])
              }
              initial={team ? teamSettings : projectSettings}
              active={
                team
                  ? []
                  : ([
                      { id: 3, name: 'Sprint', startDate: '2026-03-01', endDate: '2026-03-10' },
                    ] as Cycle[])
              }
              onClose={() => {}}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
  const save = () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === common.save)!;
  const checkboxes = () => document.querySelectorAll<HTMLButtonElement>('[role=checkbox]');
  try {
    await render(false);
    assert.equal(checkboxes().length, 2);
    act(() => checkboxes()[0]!.click());
    assert.equal(save().disabled, true);
    act(() => checkboxes()[1]!.click());
    await render(false, { ...initial, rollover: 'none', columnIds: [] });
    await act(async () => save().click());
    assert.deepEqual(writes[0], [
      'PUT',
      '/projects/org.OPS/cycle-settings',
      { ...initial, columnIds: [5], expected: initial },
    ]);
    await render(true);
    assert.equal(checkboxes().length, 3);
    act(() => checkboxes()[0]!.click());
    await act(async () => save().click());
    assert.deepEqual(writes[1], [
      'PUT',
      '/teams/1/cycle-settings',
      {
        ...teamSettings,
        defaultCycleId: null,
        states: ['backlog', 'started'],
        expected: teamSettings,
      },
    ]);
  } finally {
    await act(() => root.unmount());
    client.clear();
    // Let React Query deliver queued mutation notifications before removing window.
    await new Promise((resolve) => setTimeout(resolve, 0));
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
