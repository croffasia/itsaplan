import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { CustomFieldsImportPlan } from '../../utils/customFieldsTransfer';
import common from '../../../../../messages/en/common.json';
import settings from '../../../../../messages/en/settings.json';

const fromWindow = [
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let sent: { path: string; name: string; issueTypeId?: number | null }[];
let failName: string | null;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  sent = [];
  failName = null;
  for (const name of fromWindow) {
    const value = dom.window[name];
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        const body = JSON.parse(String(init?.body)) as {
          name: string;
          issueTypeId?: number | null;
        };
        sent.push({ path, name: body.name, issueTypeId: body.issueTypeId });
        if (body.name === failName) {
          return Response.json({ error: 'Options cannot be empty' }, { status: 422 });
        }
        return Response.json({ id: 40 + sent.length, name: body.name });
      },
    },
  });
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const field = { memberScope: null, showInBody: false, action: 'create' } as const;
const plan: CustomFieldsImportPlan = {
  newTypeNames: ['Bug'],
  fields: [
    { ...field, options: [], name: 'Severity', fieldType: 'text', type: 'Bug' },
    { ...field, options: [], name: 'Area', fieldType: 'text', type: null },
  ],
};

async function renderDialog() {
  const { default: CustomFieldsImportDialog } = await import('./CustomFieldsImportDialog');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const state = { closed: false };
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
          <CustomFieldsImportDialog
            projectKey="ops.MKT"
            plan={plan}
            existingTypes={[]}
            onClose={() => (state.closed = true)}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  return state;
}

async function clickApply() {
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('Apply'),
  )!;
  await act(async () => {
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

it('sends only what a failed Apply left out when Apply is pressed again', async () => {
  const dialog = await renderDialog();

  failName = 'Area';
  await clickApply();
  assert.deepEqual(sent, [
    { path: '/projects/ops.MKT/issue-types', name: 'Bug', issueTypeId: undefined },
    { path: '/projects/ops.MKT/custom-fields', name: 'Severity', issueTypeId: 41 },
    { path: '/projects/ops.MKT/custom-fields', name: 'Area', issueTypeId: null },
  ]);
  assert.equal(dialog.closed, false);
  assert.ok(document.body.textContent?.includes(settings.transfer.actions.applied));

  failName = null;
  sent = [];
  await clickApply();
  assert.deepEqual(sent, [
    { path: '/projects/ops.MKT/custom-fields', name: 'Area', issueTypeId: null },
  ]);
  assert.ok(dialog.closed);
});

it('a field retried after a failure goes into the issue type the first Apply created', async () => {
  const dialog = await renderDialog();

  failName = 'Severity';
  await clickApply();
  assert.deepEqual(sent, [
    { path: '/projects/ops.MKT/issue-types', name: 'Bug', issueTypeId: undefined },
    { path: '/projects/ops.MKT/custom-fields', name: 'Severity', issueTypeId: 41 },
  ]);
  assert.equal(dialog.closed, false);

  failName = null;
  sent = [];
  await clickApply();
  assert.deepEqual(sent, [
    { path: '/projects/ops.MKT/custom-fields', name: 'Severity', issueTypeId: 41 },
    { path: '/projects/ops.MKT/custom-fields', name: 'Area', issueTypeId: null },
  ]);
  assert.ok(dialog.closed);
});
