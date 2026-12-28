import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings, type ViewSettings } from '@/utils/viewSettings';
import { TooltipProvider } from '@/components/ui/tooltip';
import common from '../../../../../messages/en/common.json';
import display from '../../../../../messages/en/display.json';
import workItems from '../../../../../messages/en/workItems.json';
import KanbanBoard from './KanbanBoard';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'CustomEvent',
  'FocusEvent',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
  'MutationObserver',
  'IntersectionObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const project = {
  project: { id: 1, key: 'WEB', ref: 'eng.WEB', name: 'Web', subtasksEnabled: false },
  columns: [
    { id: 1, name: 'Backlog', stateType: 'backlog', color: '#111', position: 0 },
    { id: 2, name: 'Todo', stateType: 'unstarted', color: '#222', position: 1 },
    { id: 3, name: 'In Progress', stateType: 'started', color: '#333', position: 2 },
    { id: 4, name: 'Done', stateType: 'completed', color: '#444', position: 3 },
  ],
  issueTypes: [],
  labels: [],
  labelGroups: [],
  plannedCycles: [],
  assignees: [],
  issues: [
    { id: 101, identifier: 'WEB-1', title: 'A', columnId: 1, position: 1, priority: 'high' },
    { id: 102, identifier: 'WEB-2', title: 'B', columnId: 2, position: 1, priority: 'low' },
    { id: 103, identifier: 'WEB-3', title: 'C', columnId: 3, position: 1, priority: 'high' },
    { id: 104, identifier: 'WEB-4', title: 'D', columnId: 4, position: 1, priority: 'low' },
  ],
} as unknown as ProjectDetail;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let isPhone = false;

beforeEach(async () => {
  isPhone = false;
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://localhost:3200', privacyUrl: '', termsUrl: '' };
  dom.window.matchMedia = () =>
    ({
      matches: isPhone,
      media: '',
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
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
    IntersectionObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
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
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

function renderBoard(
  patch: Partial<ViewSettings> = {},
  {
    readOnly = false,
    onSettingsChange,
  }: { readOnly?: boolean; onSettingsChange?: (settings: ViewSettings) => void } = {},
) {
  const initial: ViewSettings = { ...defaultViewSettings('kanban'), ...patch };
  function Harness() {
    const [settings, setSettings] = useState(initial);
    return (
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale="en"
          messages={{ common, display, workItems }}
          timeZone="UTC"
          onError={() => {}}
        >
          <TooltipProvider>
            <KanbanBoard
              project={project}
              filters={EMPTY_FILTER_SET}
              columnCounts={new Map()}
              customFields={[]}
              settings={settings}
              onSettingsChange={(next) => {
                setSettings(next);
                onSettingsChange?.(next);
              }}
              onOpenIssue={() => {}}
              onAddIssue={() => {}}
              newIssueDefaults={{}}
              readOnly={readOnly}
            />
          </TooltipProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return act(async () => {
    root.render(<Harness />);
  });
}

function sortableHeaders() {
  return [...document.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]')];
}

function layoutHorizontally(elements: HTMLElement[], width = 348) {
  elements.forEach((el, index) => {
    const left = index * (width + 12);
    const rect = () =>
      ({
        x: left,
        y: 0,
        top: 0,
        bottom: 400,
        left,
        right: left + width,
        width,
        height: 400,
        toJSON: () => ({}),
      }) as DOMRect;
    el.getBoundingClientRect = rect;
    // SortableBoardColumn measures the wrapper div; give it the same horizontal rect.
    const wrapper = el.closest('[data-board-row] > div') as HTMLElement | null;
    if (wrapper) wrapper.getBoundingClientRect = rect;
    const swimlaneHeader = el.parentElement as HTMLElement | null;
    if (swimlaneHeader && !wrapper) swimlaneHeader.getBoundingClientRect = rect;
  });
}

async function keyboardDrag(handle: HTMLElement, key: 'ArrowRight' | 'ArrowLeft', steps = 1) {
  await act(async () => {
    handle.focus();
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
    );
  });
  await tick();
  for (let i = 0; i < steps; i++) {
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }),
      );
    });
  }
  await act(async () => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
    );
  });
}

describe('KanbanBoard column drag-and-drop', () => {
  it('drags state columns on FlatBoard to update statusOrder and clears it on default order', async () => {
    const updates: number[][] = [];
    await renderBoard({}, { onSettingsChange: (s) => updates.push(s.statusOrder) });

    const headers = sortableHeaders();
    assert.equal(headers.length, 4);
    layoutHorizontally(headers);

    await keyboardDrag(headers[0], 'ArrowRight', 1);
    assert.deepEqual(updates, [[2, 1, 3, 4]]);

    // Dragging it back to the first slot restores default order ([]).
    const nextHeaders = sortableHeaders();
    layoutHorizontally(nextHeaders);
    await keyboardDrag(nextHeaders[1], 'ArrowLeft', 1);
    assert.deepEqual(updates, [[2, 1, 3, 4], []]);
  });

  it('keeps a pinned column first and not draggable while reordering unpinned columns', async () => {
    const updates: number[][] = [];
    await renderBoard(
      { pinnedGroup: 'c4' },
      { onSettingsChange: (s) => updates.push(s.statusOrder) },
    );

    const headers = sortableHeaders();
    assert.deepEqual(
      headers.map((el) => el.querySelector('span')?.textContent),
      ['Backlog', 'Todo', 'In Progress'],
    );
    layoutHorizontally(headers);

    await keyboardDrag(headers[2], 'ArrowLeft', 2);
    assert.deepEqual(updates, [[3, 1, 2, 4]]);
    // Done stays rendered first in the board row.
    const firstColumnTitle = document.querySelector('[data-board-row] > div span')?.textContent;
    assert.equal(firstColumnTitle, 'Done');
  });

  it('keeps hidden and collapsed columns in their place when dragging visible columns', async () => {
    const updates: number[][] = [];
    await renderBoard(
      { hiddenGroups: ['c2'], collapsedGroups: ['c3'] },
      { onSettingsChange: (s) => updates.push(s.statusOrder) },
    );

    // Only expanded unpinned columns (Backlog and Done) are draggable; Todo is hidden and In Progress is collapsed.
    const headers = sortableHeaders();
    assert.deepEqual(
      headers.map((el) => el.querySelector('span')?.textContent),
      ['Backlog', 'Done'],
    );
    // Slots in the row: [0: Backlog, 1: In Progress (collapsed), 2: Done].
    const boardSlots = [...document.querySelectorAll<HTMLElement>('[data-board-row] > div')].slice(
      0,
      3,
    );
    layoutHorizontally(boardSlots);
    headers[0].getBoundingClientRect = boardSlots[0].getBoundingClientRect;
    headers[1].getBoundingClientRect = boardSlots[2].getBoundingClientRect;

    // Drag Done two slots left onto Backlog: hidden Todo (2) and collapsed In Progress (3) keep their place.
    await keyboardDrag(headers[1], 'ArrowLeft', 2);
    assert.deepEqual(updates, [[4, 1, 2, 3]]);
  });

  it('disables column dragging on non-status groupings, read-only boards, and phones', async () => {
    await renderBoard({ group: 'priority' });
    assert.equal(sortableHeaders().length, 0);

    await renderBoard({}, { readOnly: true });
    assert.equal(sortableHeaders().length, 0);

    isPhone = true;
    await renderBoard({});
    assert.equal(sortableHeaders().length, 0);
  });

  it('drags state columns on SwimlaneBoard and disables it when readOnly or non-status', async () => {
    const updates: number[][] = [];
    await renderBoard(
      { subgroup: 'priority' },
      { onSettingsChange: (s) => updates.push(s.statusOrder) },
    );

    const headers = sortableHeaders();
    assert.equal(headers.length, 4);
    layoutHorizontally(headers);

    await keyboardDrag(headers[0], 'ArrowRight', 1);
    assert.deepEqual(updates, [[2, 1, 3, 4]]);

    await renderBoard({ subgroup: 'priority' }, { readOnly: true });
    assert.equal(sortableHeaders().length, 0);

    await renderBoard({ group: 'priority', subgroup: 'status' });
    assert.equal(sortableHeaders().length, 0);
  });
});
