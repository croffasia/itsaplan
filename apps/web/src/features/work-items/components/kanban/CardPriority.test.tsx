import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import type { Maps } from '@/utils/project';
import common from '../../../../../messages/en/common.json';

it('edits priority in the owning project without opening, selecting or dragging the card', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://app.test/',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  win.__ITSAPLAN_ENV__ = { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' };
  win.Element.prototype.scrollIntoView = () => {};
  win.matchMedia = () =>
    Object.assign(new win.EventTarget(), {
      matches: false,
      media: '',
      onchange: null,
      addListener() {},
      removeListener() {},
    });
  const requests: unknown[] = [];
  const globals: Record<string, unknown> = {
    window: win,
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    fetch: async (url: string, init: RequestInit) => {
      const patch = JSON.parse(String(init.body));
      requests.push([new URL(url).pathname, init.method, patch]);
      return patch.priority === 'low'
        ? Response.json({ error: 'forbidden' }, { status: 403 })
        : Response.json({});
    },
  };
  for (const key of [
    'document',
    'navigator',
    'Node',
    'NodeFilter',
    'DocumentFragment',
    'Element',
    'HTMLElement',
    'HTMLButtonElement',
    'HTMLInputElement',
    'SVGElement',
    'ShadowRoot',
    'DOMRect',
    'Event',
    'CustomEvent',
    'MouseEvent',
    'PointerEvent',
    'KeyboardEvent',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
  ])
    globals[key] = win[key as keyof typeof win];
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  const { BoardCard } = await import('./BoardCard');
  const { SelectionProvider } = await import('../../context/useSelection');
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  const project = {
    project: { id: -1, ref: '' },
    viewer: { role: 'owner' },
    merged: {
      projects: [
        { project: { id: 1, ref: 'org.A' }, viewer: { role: 'owner' } },
        {
          project: { id: 2, ref: 'org.B' },
          viewer: { role: 'member' },
          permissions: { work_items: { edit: false } },
        },
      ],
    },
  } as unknown as ProjectDetail;
  const issue = {
    id: 7,
    projectId: 1,
    title: 'Ship',
    priority: 'high',
    links: [],
  } as unknown as BoardIssue;
  for (const ref of ['org.A', 'org.B'])
    client.setQueryData(qk.boardIssues(ref), { issues: [issue] });
  const opened: number[] = [];
  const presses: string[] = [];
  const record = (event: React.SyntheticEvent) => presses.push(event.type);
  const render = (patch: Partial<BoardIssue> = {}, readOnly = false, visible = true) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            messages={{ common }}
            timeZone="UTC"
            onError={() => {}}
          >
            <SelectionProvider validIds={new Set([7])}>
              <div
                onKeyDown={record}
                onMouseDown={record}
                onTouchStart={record}
                onPointerDown={record}
              >
                <BoardCard
                  issue={{ ...issue, ...patch }}
                  project={project}
                  maps={{ columnById: new Map() } as Maps}
                  properties={visible ? ['priority'] : []}
                  onOpen={(id) => opened.push(id)}
                  canEdit
                  readOnly={readOnly}
                />
              </div>
            </SelectionProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
  const badge = () => document.querySelector<HTMLButtonElement>('.kanban-card button');
  const priority = (ref: string) =>
    client.getQueryData<{ issues: BoardIssue[] }>(qk.boardIssues(ref))!.issues[0].priority;
  try {
    for (const patch of [
      { projectId: 2 },
      { projectId: 3 },
      { archivedAt: new Date().toISOString() },
    ]) {
      await render(patch);
      assert.equal(badge(), null);
      assert.ok(document.querySelector('.kanban-card svg'));
    }
    await render({}, true);
    assert.equal(badge(), null);
    await render({}, false, false);
    assert.equal(badge(), null);
    await render();
    assert.equal(badge()?.getAttribute('aria-label'), 'High priority');
    await act(() => {
      for (const type of ['mousedown', 'pointerdown', 'touchstart'])
        badge()!.dispatchEvent(new Event(type, { bubbles: true }));
      badge()!.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: ' ', code: 'Space' }),
      );
      badge()!.click();
    });
    const choose = async (key: string) => {
      const item = document.querySelector<HTMLElement>(`[cmdk-item][data-value="${key}"]`);
      assert.ok(item);
      await act(async () => {
        item.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    await choose('high');
    assert.deepEqual(requests, []);
    await act(() => badge()!.click());
    await choose('none');
    assert.equal(priority('org.A'), null);
    assert.equal(priority('org.B'), 'high');
    await render({ priority: null });
    assert.equal(badge()?.getAttribute('aria-label'), 'No priority');
    await act(() => badge()!.click());
    await choose('urgent');
    assert.equal(priority('org.A'), 'urgent');
    await render({ priority: 'urgent' });
    await act(() => badge()!.click());
    await choose('low');
    assert.equal(priority('org.A'), 'urgent');
    assert.deepEqual(requests, [
      ['/issues/7', 'PATCH', { priority: null }],
      ['/issues/7', 'PATCH', { priority: 'urgent' }],
      ['/issues/7', 'PATCH', { priority: 'low' }],
    ]);
    assert.deepEqual(presses, []);
    assert.deepEqual(opened, []);
    await act(() => document.querySelector<HTMLElement>('.kanban-card')!.click());
    assert.deepEqual(opened, [7]);
  } finally {
    await act(() => root.unmount());
    client.clear();
    win.close();
    for (const key of Object.keys(globals)) {
      if (originals[key]) Object.defineProperty(globalThis, key, originals[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
