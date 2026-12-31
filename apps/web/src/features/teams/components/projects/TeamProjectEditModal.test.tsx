import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { TeamProject } from '@/lib/api/endpoints/teams';
import common from '../../../../../messages/en/common.json';
import projects from '../../../../../messages/en/projects.json';

it('saves a description without sending back a name over the limit', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/projects',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const sent: unknown[] = [];
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    Element: window.Element,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    CustomEvent: window.CustomEvent,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') sent.push(JSON.parse(String(init.body)));
      return Response.json({});
    },
  };
  const previous = Object.keys(globals).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  const project = {
    id: 1,
    key: 'MKT',
    ref: 'MKT',
    name: 'x'.repeat(90),
    description: 'About marketing',
  } as TeamProject;
  try {
    const { default: TeamProjectEditModal } = await import('./TeamProjectEditModal');
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, projects }}>
          <QueryClientProvider client={client}>
            <TeamProjectEditModal teamId={2} project={project} onClose={() => {}} />
          </QueryClientProvider>
        </NextIntlClientProvider>,
      ),
    );
    const dialog = document.querySelector('[role="dialog"]')!;
    const save = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent === projects.editDialog.submit,
    );
    assert.ok(save);
    await act(async () => save.click());
    assert.deepEqual(sent, [{ description: 'About marketing' }]);
  } finally {
    await act(() => root.unmount());
    client.clear();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
