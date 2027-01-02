import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { ShellCtx, type ShellContext } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

async function submit({
  nextTitle,
  projectId,
  removeFirst,
}: {
  nextTitle?: string;
  projectId?: number;
  removeFirst?: boolean;
} = {}) {
  const newIssueDefaults = { projectId };
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://app.test/' });
  const win = dom.window;
  Object.defineProperty(win, '__ITSAPLAN_ENV__', { value: { apiUrl: 'https://api.test' } });
  const { promise: pending, resolve: finish } = Promise.withResolvers<void>();
  const writes: string[] = [];
  const dialogs: (string | undefined)[] = [];
  const globals = {
    window: win,
    document: win.document,
    navigator: win.navigator,
    localStorage: win.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json(null);
      writes.push(new URL(url).pathname);
      await pending;
      return Response.json({ id: 42 });
    },
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  const { QuickAddInput } = await import('./QuickAddInput');
  const { useCalendarSchedule } = await import('../../hooks/useCalendarSchedule');
  const projects = ['A', 'B'].map((key, id) => ({
    project: { id: id + 1, key, name: key, ref: 'team.' + key },
    viewer: { role: 'owner' },
    assignees: [],
    columns: [{ id: 1 }],
    issueTypes: [],
    plannedCycles: [],
  }));
  const project = {
    project: { id: 712, ref: 'board' },
    merged: { projects },
  } as unknown as ProjectDetail;
  function Row() {
    const schedule = useCalendarSchedule({
      project,
      dateField: 'dueDate',
      newIssueDefaults,
      onAddIssue: (defaults) => dialogs.push(defaults.title),
    });
    return (
      <QuickAddInput onAdd={(draft) => schedule.create('2026-06-02', draft)} onClose={() => {}} />
    );
  }
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  try {
    localStorage.setItem('quickAddProject:712', '1');
    const render = async () =>
      act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <ShellCtx.Provider value={{ project, newIssueDefaults } as ShellContext}>
              <NextIntlClientProvider locale="en" timeZone="UTC" messages={{}} onError={() => {}}>
                <Row />
              </NextIntlClientProvider>
            </ShellCtx.Provider>
          </QueryClientProvider>,
        ),
      );
    await render();
    let input = document.querySelector('input')!;
    function type(title: string) {
      act(() => {
        Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          title,
        );
        input.dispatchEvent(new win.Event('input', { bubbles: true }));
      });
    }
    assert.equal(document.querySelector('button')?.textContent, projectId ? undefined : 'A');
    type('First');
    if (removeFirst) {
      projects.shift();
      await render();
      input = document.querySelector('input')!;
    }
    // Another tab chooses B after this input has shown A.
    if (projectId == null) localStorage.setItem('quickAddProject:712', '2');
    await act(async () => {
      input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    if (nextTitle !== undefined) {
      type('');
      type(nextTitle);
    }
    await act(async () => finish());
    return { title: input.value, writes, dialogs };
  } finally {
    finish();
    await act(async () => root.unmount());
    client.clear();
    win.close();
    for (const key of Object.keys(globals)) {
      const desc = saved[key];
      if (desc) Object.defineProperty(globalThis, key, desc);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

it('creates in the project the quick add shows even if another tab changes its pick', async () => {
  const { title, writes } = await submit();
  assert.deepEqual(writes, ['/projects/team.A/issues']);
  assert.equal(title, '');
});

it('uses the project pinned by a filter when the picker is hidden', async () => {
  const { writes } = await submit({ projectId: 2 });
  assert.deepEqual(writes, ['/projects/team.B/issues']);
});

it('asks where to create the draft if its project leaves the board before Enter', async () => {
  const { writes, dialogs } = await submit({ removeFirst: true });
  assert.deepEqual(writes, []);
  assert.deepEqual(dialogs, ['First']);
});

for (const nextTitle of ['Second', 'First']) {
  it(`keeps the new draft "${nextTitle}" typed while saving "First"`, async () => {
    const { title, writes } = await submit({ nextTitle });
    assert.equal(writes.length, 1);
    assert.equal(title, nextTitle);
  });
}
