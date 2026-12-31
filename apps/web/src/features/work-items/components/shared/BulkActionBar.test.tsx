import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import common from '../../../../../messages/en/common.json';
import workItems from '../../../../../messages/en/workItems.json';

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let requests: { path: string; ids: number[] }[];

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test',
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
  originals = new Map();
  for (const [key, value] of Object.entries(globals)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  originalFetch = globalThis.fetch;
  requests = [];
  globalThis.fetch = (async (input, init) => {
    requests.push({
      path: new URL(String(input)).pathname,
      ids: JSON.parse(String(init?.body)).ids,
    });
    return Response.json({ deleted: 1 });
  }) as typeof fetch;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  client = new QueryClient();
});

afterEach(async () => {
  await act(() => root.unmount());
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function render(ids: number[], id = 1) {
  const { ProjectAccessCtx } = await import('@/context/shellContext');
  const { TooltipProvider } = await import('@/components/ui/tooltip');
  const { BulkSelection } = await import('./BulkSelection');
  const { SelectAllToggle } = await import('./SelectAllToggle');
  const project = {
    project: { id, ref: 'team/P' + id },
    viewer: { role: 'owner' },
    issues: ids.map((id) => ({ id, subtaskCount: 0 })),
    columns: [],
    labels: [],
    plannedCycles: [],
    assignees: [],
  } as unknown as ProjectDetail;
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, workItems }}>
        <QueryClientProvider client={client}>
          <ProjectAccessCtx.Provider value={project}>
            <TooltipProvider>
              <BulkSelection project={project} issues={project.issues}>
                <SelectAllToggle ids={[ids[0]!]} />
              </BulkSelection>
            </TooltipProvider>
          </ProjectAccessCtx.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
}

const dialog = () => document.querySelector('[role="dialog"]');

function button(label: string) {
  const match = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === label || b.getAttribute('aria-label') === label,
  );
  assert.ok(match, label);
  return match;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

async function keydown(key: string) {
  const event = new dom.window.KeyboardEvent('keydown', {
    key,
    metaKey: key === 'a',
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    document.activeElement!.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

it('does not extend a pending deletion when pressing Cmd+A in the dialog', async () => {
  await render([1, 2, 3, 4]);
  await click(workItems.selectAll);
  await click(common.delete);
  const confirm = button('Delete 1 issue');
  confirm.focus();
  const prevented = await keydown('a');
  await act(async () => confirm.click());
  assert.deepEqual(requests, [{ path: '/projects/team/P1/issues/bulk/delete', ids: [1] }]);
  assert.equal(prevented, false);
});

it('Escape closes the dialog before clearing the selection', async () => {
  await render([1, 2]);
  await click(workItems.selectAll);
  await click(common.delete);
  await keydown('Escape');
  assert.ok(!dialog());
  assert.match(document.body.textContent!, /1 selected/);
  await keydown('Escape');
  assert.doesNotMatch(document.body.textContent!, /1 selected/);
});

it('dismisses the confirmation when filtering changes the selection', async () => {
  await render([1, 2, 3]);
  assert.equal(await keydown('a'), true);
  await click(common.delete);
  await render([3, 2, 1]);
  assert.ok(dialog());
  await render([2, 3]);
  assert.ok(!dialog());
  assert.deepEqual(requests, []);
});

it('does not reopen a confirmation when selecting issues in another project', async () => {
  await render([1]);
  await keydown('a');
  await click(common.delete);
  assert.ok(dialog());
  await render([2, 3], 2);
  await keydown('a');
  assert.match(document.body.textContent!, /2 selected/);
  assert.ok(!dialog());
  assert.deepEqual(requests, []);
});
