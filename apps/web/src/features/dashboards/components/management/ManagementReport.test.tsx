import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SyncProvider } from '@/context/syncContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import dashboards from '../../../../../messages/en/dashboards.json';
import { managementTotals } from '../../utils/management';
import ManagementReport from './ManagementReport';

const empty = managementTotals([]);
const people = [
  { ...empty, userId: 'a', name: 'Ada', assigned: 4, completed: 2, loggedMinutes: 30 },
  { ...empty, userId: null, name: null, assigned: 1, completed: 1 },
  { ...empty, userId: 'b', name: 'Bea', loggedMinutes: 90 },
];
const readBlob = globalThis.fetch;
const keys = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'];
let originals: (PropertyDescriptor | undefined)[];
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let requests: URL[];
let boardRev: string;
let pending: Promise<Response> | undefined;

beforeEach(async () => {
  originals = keys.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  dom = new JSDOM('<div id="root"></div>');
  requests = [];
  boardRev = '1';
  pending = undefined;
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (url: string) => {
        const request = new URL(url);
        if (request.pathname === '/sync/rev') {
          assert.equal(request.searchParams.get('scopes'), 'board:7');
          return Response.json({ revs: { 'board:7': boardRev } });
        }
        requests.push(request);
        if (pending) return pending;
        return Response.json({
          people: request.searchParams.has('from') ? people.slice(1) : people,
        });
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
  keys.forEach((key, i) => {
    if (originals[i]) Object.defineProperty(globalThis, key, originals[i]);
    else Reflect.deleteProperty(globalThis, key);
  });
});

async function render(timeLoggingEnabled = true, initiativesEnabled = false) {
  const project = {
    project: { id: 7, ref: 'ops.PLAN', timeLoggingEnabled, initiativesEnabled },
    issues: [{ initiative: { id: 42, title: 'Launch' } }],
  } as unknown as ProjectDetail;
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ dashboards }} timeZone="UTC">
          <SyncProvider>
            <ManagementReport project={project} />
          </SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await waitFor('tbody');
}

async function waitFor(selector: string) {
  for (let i = 0; i < 30 && !document.querySelector(selector); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  assert.ok(document.querySelector(selector));
}

function change(field: HTMLInputElement | HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
  act(() => {
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
}

it('filters progress and the CSV by member but keeps project shares', async () => {
  await render();
  assert.equal(document.querySelectorAll('tbody tr').length, 3);
  change(document.querySelector('select')!, 'a');
  assert.equal(requests.length, 1);
  assert.equal(document.querySelectorAll('tbody tr').length, 1);
  assert.match(document.querySelector('section')!.textContent!, /50%/);
  const cells = Array.from(document.querySelectorAll('tbody td'), (cell) => cell.textContent);
  assert.ok(cells.includes('66.67%'));
  assert.ok(cells.includes('25%'));

  let csv!: Promise<string>;
  dom.window.HTMLAnchorElement.prototype.click = function () {
    assert.match(this.href, /^blob:/);
    assert.equal(this.download, 'ops.PLAN-report.csv');
    csv = readBlob(this.href).then((response) => response.text());
  };
  act(() => document.querySelector('button')!.click());
  const text = await csv;
  assert.match(text, /"Ada"/);
  assert.doesNotMatch(text, /"Bea"/);
  assert.equal(text.trim().split('\r\n').length, 2);
});

it('hides logged hours and people with only time entries when logging is off', async () => {
  await render(false);
  assert.equal(document.querySelectorAll('tbody tr').length, 2);
  assert.ok(!document.body.textContent?.includes('Bea'));
  assert.ok(!document.body.textContent?.includes(dashboards.management.logged));
  assert.ok(!document.body.textContent?.includes(dashboards.management.timeShare));
});

it('keeps the chosen member when the next period has no rows for them', async () => {
  await render();
  const select = document.querySelector('select')!;
  change(select, 'a');
  change(document.querySelector('input')!, '2026-02-01');
  await waitFor('p');
  assert.equal(select.value, 'a');
  assert.equal(document.querySelector('tbody'), null);
  assert.equal(document.querySelector('button')!.disabled, true);
  change(select, '');
  assert.equal(document.querySelectorAll('tbody tr').length, 2);
});

it('requests the selected dates and initiative and blocks an inverted range', async () => {
  await render(true, true);
  const [from, to] = document.querySelectorAll('input');
  change(document.querySelector('select')!, '42');
  change(from!, '2026-02-01');
  change(to!, '2026-02-28');
  const last = requests.at(-1)!;
  assert.equal(last.pathname, '/projects/ops.PLAN/analytics/management');
  assert.deepEqual(Object.fromEntries(last.searchParams), {
    from: '2026-02-01',
    to: '2026-02-28',
    initiativeId: '42',
  });
  change(to!, '2026-01-31');
  assert.equal(requests.at(-1), last);
  assert.equal(
    document.querySelector('[role=alert]')?.textContent,
    dashboards.management.invalidRange,
  );
  assert.equal(document.querySelector('button')!.disabled, true);
});

it('refreshes on board changes and blocks stale CSV exports until the new totals arrive', async () => {
  await render();
  const refresh = Promise.withResolvers<Response>();
  pending = refresh.promise;
  boardRev = '2';
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['sync', 'rev'] });
  });
  await waitFor('button:disabled');
  assert.equal(requests.length, 2);
  await act(async () => {
    refresh.resolve(Response.json({ people: people.slice(1) }));
  });
  await waitFor('button:enabled');
  assert.equal(document.querySelectorAll('tbody tr').length, 2);
  assert.ok(!document.body.textContent?.includes('Ada'));
});
