import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { ShellCtx, type ShellContext } from '@/context/shellContext';
import type { Column } from '@/lib/api/endpoints/columns';
import { defaultViewSettings, type ViewSettings } from '@/utils/viewSettings';
import type { WorkItemsView } from '@/utils/viewTypes';
import display from '../../../messages/en/display.json';
import issue from '../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'FocusEvent',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const columns = [
  { id: 1, name: 'Backlog', stateType: 'backlog', color: '#111', position: 0 },
  { id: 2, name: 'Todo', stateType: 'unstarted', color: '#222', position: 1 },
  { id: 3, name: 'In Progress', stateType: 'started', color: '#333', position: 2 },
  { id: 4, name: 'Done', stateType: 'completed', color: '#444', position: 3 },
] as Column[];

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://localhost:3200', privacyUrl: '', termsUrl: '' };
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperties(globalThis, {
    PointerEvent: { configurable: true, value: dom.window.PointerEvent ?? dom.window.MouseEvent },
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const { createRoot } = await import('react-dom/client');
  const el = document.querySelector('#root');
  assert.ok(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderPopover(statusOrder: number[], onChange: (next: number[]) => void = () => {}) {
  const { default: DisplayStatusOrderPopover } = await import('./DisplayStatusOrderPopover');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ display }} timeZone="UTC" onError={() => {}}>
        <DisplayStatusOrderPopover
          columns={columns}
          statusOrder={statusOrder}
          onChange={onChange}
        />
      </NextIntlClientProvider>,
    ),
  );
}

function triggerButton() {
  const button = document.querySelector<HTMLButtonElement>('[data-slot="popover-trigger"]');
  assert.ok(button);
  return button;
}

function rowNames() {
  return [...document.querySelectorAll('[aria-roledescription="sortable"]')].map(
    (el) => el.textContent?.trim() ?? '',
  );
}

function resetButton() {
  return [
    ...document.querySelectorAll<HTMLButtonElement>('[data-slot="popover-content"] button'),
  ].find((b) => b.textContent?.trim() === display.rows.resetOrder);
}

describe('DisplayStatusOrderPopover', () => {
  it('shows Default as the trigger value and opens the default state list without Reset', async () => {
    await renderPopover([]);
    const trigger = triggerButton();
    assert.equal(trigger.textContent?.trim(), display.rows.stateOrderDefault);
    assert.equal(document.querySelector('[data-slot="popover-content"]'), null);

    await act(async () => trigger.click());
    assert.ok(document.querySelector('[data-slot="popover-content"]'));
    assert.deepEqual(rowNames(), ['Backlog', 'Todo', 'In Progress', 'Done']);
    assert.equal(resetButton(), undefined);
  });

  it('shows Custom, ignores deleted ids, appends new states, and resets on click', async () => {
    const changes: number[][] = [];
    await renderPopover([3, 99, 2], (next) => changes.push(next));
    const trigger = triggerButton();
    assert.equal(trigger.textContent?.trim(), display.rows.stateOrderCustom);

    await act(async () => trigger.click());
    assert.deepEqual(rowNames(), ['In Progress', 'Todo', 'Backlog', 'Done']);

    const reset = resetButton();
    assert.ok(reset);
    await act(async () => reset.click());
    assert.deepEqual(changes, [[]]);
  });

  it('keeps the popover open while dragging a state and across reorder updates', async () => {
    const { default: DisplayStatusOrderPopover } = await import('./DisplayStatusOrderPopover');
    function Controlled() {
      const [statusOrder, setStatusOrder] = useState<number[]>([]);
      return (
        <DisplayStatusOrderPopover
          columns={columns}
          statusOrder={statusOrder}
          onChange={setStatusOrder}
        />
      );
    }
    await act(async () =>
      root.render(
        <NextIntlClientProvider
          locale="en"
          messages={{ display }}
          timeZone="UTC"
          onError={() => {}}
        >
          <Controlled />
        </NextIntlClientProvider>,
      ),
    );

    const trigger = triggerButton();
    await act(async () => trigger.click());
    const rows = [...document.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]')];
    assert.equal(rows.length, 4);

    // Give rows distinct vertical rects so sortableKeyboardCoordinates can move between them.
    rows.forEach((row, index) => {
      row.getBoundingClientRect = () =>
        ({
          x: 0,
          y: index * 28,
          top: index * 28,
          bottom: (index + 1) * 28,
          left: 0,
          right: 200,
          width: 200,
          height: 28,
          toJSON: () => ({}),
        }) as DOMRect;
    });

    const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

    // Pick up the first state with Space; Escape while dragging cancels the drag without closing.
    await act(async () => {
      rows[0].focus();
      rows[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
      );
    });
    await tick();
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    assert.ok(document.querySelector('[data-slot="popover-content"]'));

    // Pick up again, move down one slot, and drop: order updates and popover stays open.
    await act(async () => {
      rows[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
      );
    });
    await tick();
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
      );
    });
    assert.ok(document.querySelector('[data-slot="popover-content"]'));
    assert.deepEqual(rowNames(), ['Todo', 'Backlog', 'In Progress', 'Done']);
    assert.equal(trigger.textContent?.trim(), display.rows.stateOrderCustom);
  });
});

async function renderBody(
  view: WorkItemsView,
  patch: Partial<ViewSettings>,
  cols: Column[] = columns,
) {
  const { default: DisplaySettingsBody } = await import('./DisplaySettingsBody');
  const settings: ViewSettings = { ...defaultViewSettings(view), ...patch };
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ display }} timeZone="UTC" onError={() => {}}>
        <DisplaySettingsBody
          view={view}
          onViewChange={() => {}}
          settings={settings}
          onSettingsChange={() => {}}
          columns={cols}
          customFields={[]}
          issueTypes={[]}
        />
      </NextIntlClientProvider>,
    ),
  );
  return [...document.querySelectorAll('span')].map((el) => el.textContent?.trim());
}

describe('DisplaySettingsBody rows', () => {
  it('selects parent lanes instead of grouping by a field and restores subtask controls on exit', async () => {
    const { default: DisplaySettingsBody } = await import('./DisplaySettingsBody');
    const shell = { project: { project: { subtasksEnabled: true } } } as ShellContext;
    window.HTMLElement.prototype.scrollIntoView = () => {};
    function Controlled() {
      const [settings, setSettings] = useState<ViewSettings>({
        ...defaultViewSettings('kanban'),
        subgroup: 'priority',
      });
      return (
        <DisplaySettingsBody
          view="kanban"
          onViewChange={() => {}}
          settings={settings}
          onSettingsChange={setSettings}
          columns={columns}
          customFields={[]}
          issueTypes={[]}
        />
      );
    }
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" messages={{ display, issue }} timeZone="UTC">
          <ShellCtx.Provider value={shell}>
            <Controlled />
          </ShellCtx.Provider>
        </NextIntlClientProvider>,
      ),
    );
    const pick = async (index: number, label: string) => {
      const trigger = document.querySelectorAll<HTMLElement>('[role="combobox"]')[index];
      await act(async () => trigger.click());
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (item) => item.textContent === label,
      );
      assert.ok(option);
      await act(async () => option.click());
    };
    await pick(1, issue.subtasks.parent);
    assert.ok(document.body.textContent?.includes(display.rows.separateGroups));
    assert.ok(!document.body.textContent?.includes(display.rows.separateCards));
    await pick(0, display.groupFields.priority);
    assert.ok(document.body.textContent?.includes(display.rows.separateCards));
    assert.ok(!document.body.textContent?.includes(display.rows.separateGroups));
  });

  it('shows State order only when status order affects the active view', async () => {
    const hasStateOrder = async (
      view: WorkItemsView,
      patch: Partial<ViewSettings>,
      cols?: Column[],
    ) => (await renderBody(view, patch, cols)).includes(display.rows.stateOrder);

    assert.equal(
      await hasStateOrder('table', { group: 'none', sort: { field: 'status', dir: 'asc' } }),
      true,
    );
    assert.equal(
      await hasStateOrder('table', { group: 'priority', sort: { field: 'status', dir: 'desc' } }),
      true,
    );
    assert.equal(
      await hasStateOrder('kanban', { group: 'priority', sort: { field: 'status', dir: 'asc' } }),
      true,
    );
    assert.equal(await hasStateOrder('table', { group: 'priority', subgroup: 'status' }), true);
    assert.equal(await hasStateOrder('table', { group: 'none', subgroup: 'status' }), false);
    assert.equal(
      await hasStateOrder('table', { group: 'none', sort: { field: 'priority', dir: 'asc' } }),
      false,
    );
    assert.equal(
      await hasStateOrder('kanban', { group: 'priority', sort: { field: 'manual', dir: 'asc' } }),
      false,
    );
    assert.equal(
      await hasStateOrder('calendar', { group: 'status', sort: { field: 'status', dir: 'asc' } }),
      false,
    );
    assert.equal(
      await hasStateOrder('table', { group: 'none', sort: { field: 'status', dir: 'asc' } }, [
        columns[0],
      ]),
      false,
    );
  });

  it('labels ordering as Work item order in the Display panel and keeps Ordering by default', async () => {
    const labels = await renderBody('kanban', {});
    assert.ok(labels.includes(display.rows.workItemOrder));
    assert.ok(!labels.includes(display.rows.ordering));

    const { default: DisplayOrderingRow } = await import('./DisplayOrderingRow');
    await act(async () =>
      root.render(
        <NextIntlClientProvider
          locale="en"
          messages={{ display }}
          timeZone="UTC"
          onError={() => {}}
        >
          <DisplayOrderingRow
            sort={{ field: 'title', dir: 'asc' }}
            options={[{ value: 'title', label: 'Name' }]}
            onChange={() => {}}
          />
        </NextIntlClientProvider>,
      ),
    );
    const defaultLabels = [...document.querySelectorAll('span')].map((el) =>
      el.textContent?.trim(),
    );
    assert.ok(defaultLabels.includes(display.rows.ordering));
  });
});
