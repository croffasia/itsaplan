import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import cycles from '../../../../messages/en/cycles.json';
import common from '../../../../messages/en/common.json';

it('counts every issue that would lose its cycle and distinguishes hidden issues', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/cycles',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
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
  };
  const previous = Object.keys(globals).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  try {
    const { default: DeleteCycleDialog } = await import('./DeleteCycleDialog');
    async function description(total: number, hidden: number) {
      const cycle = {
        id: 1,
        teamId: 2,
        name: 'Sprint 1',
        progress: { total, hidden, completed: 0, canceled: 0 },
      } as Cycle;
      await act(async () =>
        root.render(
          <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, cycles }}>
            <QueryClientProvider client={client}>
              <DeleteCycleDialog cycle={cycle} onClose={() => {}} onDeleted={() => {}} />
            </QueryClientProvider>
          </NextIntlClientProvider>,
        ),
      );
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog);
      return dialog.textContent;
    }

    const hiddenOnly = await description(0, 2);
    assert.match(hiddenOnly, /2 issues are left without a cycle/);
    assert.match(hiddenOnly, /2 issues in projects you cannot see/);
    assert.doesNotMatch(hiddenOnly, /It holds no issues/);
    const mixed = await description(2, 1);
    assert.match(mixed, /3 issues are left without a cycle/);
    assert.match(mixed, /1 issue in projects you cannot see/);
    const visibleOnly = await description(1, 0);
    assert.match(visibleOnly, /1 issue is left without a cycle/);
    assert.doesNotMatch(visibleOnly, /projects you cannot see/);
    const empty = await description(0, 0);
    assert.match(empty, /It holds no issues/);
    assert.doesNotMatch(empty, /projects you cannot see/);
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
