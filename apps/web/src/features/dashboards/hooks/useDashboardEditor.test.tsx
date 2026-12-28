import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import dashboards from '../../../../messages/en/dashboards.json';
import { useDashboardEditor } from './useDashboardEditor';

const names = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'];
let originals: (PropertyDescriptor | undefined)[];
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let editor: ReturnType<typeof useDashboardEditor>;
let respond: (response: Response) => void;
let open: (id: number | null) => void;
let saving: Promise<void>;

function Overview() {
  editor = useDashboardEditor('TEST', [], null, open);
  return null;
}

beforeEach(async () => {
  originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  dom = new JSDOM('<div id="root"></div>');
  const request = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: () => request },
  });
  client = new QueryClient();
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  names.forEach((name, i) => {
    const descriptor = originals[i];
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
});

async function saveOverview(onSelect: typeof open) {
  open = onSelect;
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ dashboards }} timeZone="UTC">
          <Overview />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  act(() => editor.updateWidget(editor.layout[0].id, { title: 'My work' }));
  await act(async () => {
    saving = editor.save();
  });
  assert.equal(editor.saving, true);
}

it('keeps Overview busy until the created dashboard opens', async () => {
  let opened!: () => void;
  const selected: (number | null)[] = [];
  await saveOverview((id) => {
    selected.push(id);
    return new Promise<void>((resolve) => {
      opened = resolve;
    });
  });
  await act(async () => {
    respond(Response.json({ id: 8 }));
    await saving;
  });
  assert.deepEqual(selected, [8]);
  assert.equal(editor.saving, true);
  await act(async () => opened());
  assert.equal(editor.saving, false);
});

it('does not navigate back to the created dashboard after leaving Overview', async () => {
  const selected: (number | null)[] = [];
  await saveOverview((id) => selected.push(id));
  act(() => root.render(null));
  respond(Response.json({ id: 8 }));
  await saving;
  assert.deepEqual(selected, []);
});

it('keeps the Overview draft editable after a failed create', async () => {
  await saveOverview(() => assert.fail('failed create cannot navigate'));
  await act(async () => {
    respond(Response.json({ error: 'Not saved' }, { status: 500 }));
    await assert.rejects(saving, /Not saved/);
  });
  assert.equal(editor.saving, false);
  assert.equal(editor.dirty, true);
  assert.equal(editor.layout[0].title, 'My work');
});

it('respects a tab selected before Overview finishes leaving the screen', async () => {
  const selected: (number | null)[] = [];
  await saveOverview((id) => selected.push(id));
  act(() => editor.selectDashboard(4));
  await act(async () => {
    respond(Response.json({ id: 8 }));
    await saving;
  });
  assert.deepEqual(selected, [4]);
});
