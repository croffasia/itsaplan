import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { SyncProvider } from '@/context/syncContext';
import { ProjectAccessCtx } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings, type ViewSettings } from '@/utils/viewSettings';
import { TooltipProvider } from '@/components/ui/tooltip';
import common from '../../../../../messages/en/common.json';
import display from '../../../../../messages/en/display.json';
import issue from '../../../../../messages/en/issue.json';
import workItems from '../../../../../messages/en/workItems.json';
import { ImagePreviewsContext } from '../../context/useImagePreview';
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
  customFields: [],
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
  const rawRect = dom.window.HTMLElement.prototype.getBoundingClientRect;
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    const isFixed = this.style.position === 'fixed';
    const parentFixed = this.parentElement?.style.position === 'fixed';
    if (isFixed || parentFixed) {
      const style = isFixed ? this.style : this.parentElement!.style;
      const left = Number.parseFloat(style.left) || 0;
      const top = Number.parseFloat(style.top) || 0;
      const width = isFixed ? Number.parseFloat(style.width) || 256 : 256;
      const height = isFixed ? Number.parseFloat(style.height) || 40 : 40;
      return makeRect(left, top, width, height);
    }
    return rawRect.call(this);
  };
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

async function renderBoard(
  patch: Partial<ViewSettings> = {},
  {
    initialProject = project,
    readOnly = false,
    canEdit = true,
    parentIssues,
    onOpenIssue = () => {},
    onSettingsChange,
  }: {
    initialProject?: ProjectDetail;
    readOnly?: boolean;
    canEdit?: boolean;
    parentIssues?: ProjectDetail['issues'];
    onOpenIssue?: (id: number) => void;
    onSettingsChange?: (settings: ViewSettings) => void;
  } = {},
) {
  const initial: ViewSettings = { ...defaultViewSettings('kanban'), ...patch };
  const access = {
    viewer: { role: 'member' as const, teamRole: null, via: 'member' as const },
    permissions: {
      work_items: { read: true, edit: canEdit, create: canEdit, delete: canEdit },
      views: { read: true, edit: false, create: false, delete: false },
    },
  } as unknown as Pick<ProjectDetail, 'viewer' | 'permissions'>;
  const client = new QueryClient();
  function Harness({ data }: { data: ProjectDetail }) {
    const [settings, setSettings] = useState(initial);
    return (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={{ common, display, issue, workItems }}
          timeZone="UTC"
          onError={() => {}}
        >
          <ProjectAccessCtx.Provider value={access}>
            <TooltipProvider>
              <KanbanBoard
                project={{ ...data, ...access }}
                filters={EMPTY_FILTER_SET}
                columnCounts={new Map()}
                customFields={[]}
                settings={settings}
                onSettingsChange={(next) => {
                  setSettings(next);
                  onSettingsChange?.(next);
                }}
                onOpenIssue={onOpenIssue}
                parentIssues={parentIssues}
                onAddIssue={() => {}}
                newIssueDefaults={{}}
                readOnly={readOnly}
              />
            </TooltipProvider>
          </ProjectAccessCtx.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  const render = (data: ProjectDetail) =>
    act(async () => {
      root.render(
        <ImagePreviewsContext.Provider value={initial.showImagePreviews}>
          <Harness data={data} />
        </ImagePreviewsContext.Provider>,
      );
    });
  await render(initialProject);
  return render;
}

function sortableHeaders() {
  return [...document.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]')];
}

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    top,
    bottom: top + height,
    left,
    right: left + width,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

function layoutHorizontally(
  elements: HTMLElement[],
  { rtl = false, offsetLeft = 0 }: { rtl?: boolean; offsetLeft?: number } = {},
) {
  const width = 348;
  elements.forEach((el, index) => {
    const slot = rtl ? elements.length - 1 - index : index;
    const left = offsetLeft + slot * (width + 12);
    const rect = () => makeRect(left, 0, width, 400);
    el.getBoundingClientRect = rect;
    const wrapper = el.closest('[data-board-row] > div') as HTMLElement | null;
    if (wrapper) {
      wrapper.getBoundingClientRect = rect;
      // Give nested drop areas inset rects so keyboard drag is tested with real card targets.
      wrapper.querySelectorAll<HTMLElement>('[data-board-drop-layer] div').forEach((child) => {
        child.getBoundingClientRect = () => makeRect(left + 8, 40, width - 16, 352);
      });
    }
    const swimlaneHeader = el.parentElement as HTMLElement | null;
    if (swimlaneHeader && !wrapper) swimlaneHeader.getBoundingClientRect = rect;
  });
}

async function mouseDrag(
  handle: HTMLElement,
  from: { x: number; y: number },
  points: { x: number; y: number }[],
) {
  await act(async () => {
    handle.dispatchEvent(
      new MouseEvent('mousedown', { button: 0, clientX: from.x, clientY: from.y, bubbles: true }),
    );
  });
  for (const point of points) {
    await act(async () => {
      document.dispatchEvent(
        new MouseEvent('mousemove', { clientX: point.x, clientY: point.y, bubbles: true }),
      );
    });
  }
  const last = points[points.length - 1] ?? from;
  await act(async () => {
    document.dispatchEvent(
      new MouseEvent('mouseup', { clientX: last.x, clientY: last.y, bubbles: true }),
    );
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

it('keeps keyboard focus when a card gains or loses its cover', async () => {
  Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', { value: 120 });
  let resize: (height: number) => void;
  dom.window.ResizeObserver = class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (target.hasAttribute('data-index')) {
        resize = (blockSize) => {
          const size = [{ blockSize, inlineSize: 320 }];
          const entry = {
            target,
            borderBoxSize: size,
            contentBoxSize: size,
            devicePixelContentBoxSize: size,
            contentRect: target.getBoundingClientRect(),
          };
          this.callback([entry], this);
        };
      }
    }
    unobserve() {}
    disconnect() {}
  };
  const issue = { ...project.issues[0], links: [] };
  const initialProject = { ...project, issues: [issue] };
  const update = await renderBoard({ showImagePreviews: true, properties: [] }, { initialProject });
  const card = document.querySelector<HTMLElement>('.kanban-card')!;
  const stack = card.closest<HTMLElement>('[data-index]')!.parentElement!;
  const height = () => Number.parseFloat(stack.style.height);
  const initialHeight = height();
  card.focus();
  assert.ok(document.activeElement === card);
  const imagePreviewUrl =
    '/attachments/71bcdcea-3680-45a9-9cf8-409b7dc7443d/raw?v=0123456789AaBbCcDdEe_-';
  await update({ ...project, issues: [{ ...issue, imagePreviewUrl }] });
  assert.ok(document.activeElement === card);
  assert.ok(card.querySelector('img'));
  await act(async () => resize(280));
  assert.equal(height(), initialHeight + 160);
  await update(initialProject);
  assert.ok(document.activeElement === card);
  assert.equal(card.querySelector('img'), null);
  await act(async () => resize(120));
  assert.equal(height(), initialHeight);
});

describe('KanbanBoard parent swimlanes', () => {
  const [story, code, task, qa] = project.issues.map((item) => ({
    ...item,
    projectId: project.project.id,
    parentId: null,
    links: [],
  }));
  const issues = [
    { ...story, title: 'Checkout', estimatePoints: 5, estimateMinutes: 90 },
    { ...code, title: 'API', parentId: story.id },
    { ...qa, title: 'Test', parentId: code.id },
    { ...task, title: 'Other' },
  ];
  const board = {
    ...project,
    project: {
      ...project.project,
      subtasksEnabled: true,
      pointsEstimateEnabled: true,
      timeEstimateEnabled: true,
    },
    issues,
  };
  const settings = { parentSwimlanes: true, properties: [] };
  const cards = () =>
    [...document.querySelectorAll('.kanban-card')].map((card) => card.textContent);

  beforeEach(() => {
    // The row virtualizer needs a nonzero viewport in jsdom.
    Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', { value: 640 });
  });

  it('shows the empty state when a read-only scope excludes all parent lanes', async () => {
    await renderBoard(
      { ...settings, showEmptyGroups: false },
      { initialProject: { ...board, issues: [] }, parentIssues: issues, readOnly: true },
    );
    assert.ok(document.body.textContent?.includes(workItems.empty.title));
    assert.deepEqual(cards(), []);
  });

  it('opens the parent and folds its descendants without hiding unrelated cards', async () => {
    const opened: number[] = [];
    const update = await renderBoard(settings, {
      initialProject: board,
      parentIssues: issues,
      onOpenIssue: (id) => opened.push(id),
    });
    const title = document.querySelector<HTMLButtonElement>('button[title="Checkout"]');
    assert.ok(title);
    assert.match(title.textContent ?? '', /WEB-1/);
    assert.ok(title.parentElement?.querySelector('[title="Backlog"]'));
    assert.equal(document.querySelector('[title="Story points"]')?.textContent, '5');
    assert.equal(document.querySelector('[title="Time estimate"]')?.textContent, '1h 30m');
    assert.equal(document.querySelector('[title="1 of 2 subtasks done"]')?.textContent, '1/2');
    assert.ok(document.querySelector('[aria-label="New subtask of WEB-1"]'));
    assert.ok(document.body.textContent?.includes(issue.subtaskDisposal.tagNoParent));
    assert.deepEqual(cards(), ['API', 'Test', 'Other']);

    await act(async () => title.click());
    assert.deepEqual(opened, [story.id]);
    const toggle = document.querySelector<HTMLButtonElement>('[aria-label="Collapse Checkout"]')!;
    await act(async () => toggle.click());
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(cards(), ['Other']);
    await act(async () => toggle.click());
    assert.deepEqual(cards(), ['API', 'Test', 'Other']);

    await update({
      ...board,
      issues: issues.map((i) => (i.id === code.id ? { ...i, columnId: qa.columnId } : i)),
    });
    assert.ok(document.querySelector('[title="2 of 2 subtasks done"]'));
  });

  it('switches between parent lanes and ordinary cards without changing subtask preferences', async () => {
    const { default: BoardLayout } = await import('../BoardLayout');
    const client = new QueryClient();
    const render = (parentSwimlanes: boolean) =>
      act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <SyncProvider>
              <NextIntlClientProvider
                locale="en"
                messages={{ common, display, issue, workItems }}
                timeZone="UTC"
                onError={() => {}}
              >
                <TooltipProvider>
                  <BoardLayout
                    view="kanban"
                    widthScope="all"
                    allIssues={issues}
                    project={board}
                    settings={{
                      ...defaultViewSettings('kanban'),
                      properties: [],
                      parentSwimlanes,
                      showSubtasks: false,
                    }}
                    filters={EMPTY_FILTER_SET}
                    columnCounts={new Map()}
                    customFields={[]}
                    onSettingsChange={() => {}}
                    onOpenIssue={() => {}}
                    onAddIssue={() => {}}
                    newIssueDefaults={{}}
                    readOnly
                  />
                </TooltipProvider>
              </NextIntlClientProvider>
            </SyncProvider>
          </QueryClientProvider>,
        ),
      );
    await render(false);
    assert.deepEqual(cards(), ['Checkout', 'Other']);
    await render(true);
    assert.deepEqual(cards(), ['API', 'Test', 'Other']);
    await render(false);
    assert.deepEqual(cards(), ['Checkout', 'Other']);
  });

  it('opens a parent outside the cycle on a read-only board without write controls', async () => {
    const opened: number[] = [];
    await renderBoard(settings, {
      initialProject: { ...board, issues: issues.slice(1, 3) },
      parentIssues: issues,
      readOnly: true,
      onOpenIssue: (id) => opened.push(id),
    });
    assert.deepEqual(cards(), ['API', 'Test']);
    assert.equal(document.querySelector('[aria-label="New subtask of WEB-1"]'), null);
    assert.equal(sortableHeaders().length, 0);
    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[title="Checkout"]')!.click(),
    );
    assert.deepEqual(opened, [story.id]);
  });
});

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

  it('disables column dragging on non-status groupings, read-only boards, read-only members, and phones', async () => {
    await renderBoard({ group: 'priority' });
    assert.equal(sortableHeaders().length, 0);

    await renderBoard({}, { readOnly: true });
    assert.equal(sortableHeaders().length, 0);

    await renderBoard({}, { canEdit: false });
    assert.equal(sortableHeaders().length, 0);

    isPhone = true;
    await renderBoard({});
    assert.equal(sortableHeaders().length, 0);
  });

  it('mirrors keyboard column dragging in RTL on FlatBoard and SwimlaneBoard', async () => {
    const flatUpdates: number[][] = [];
    await renderBoard({}, { onSettingsChange: (s) => flatUpdates.push(s.statusOrder) });
    const flatHeaders = sortableHeaders();
    layoutHorizontally(flatHeaders, { rtl: true });

    await keyboardDrag(flatHeaders[0], 'ArrowLeft', 1);
    assert.deepEqual(flatUpdates, [[2, 1, 3, 4]]);

    const nextFlat = sortableHeaders();
    layoutHorizontally(nextFlat, { rtl: true });
    await keyboardDrag(nextFlat[1], 'ArrowRight', 1);
    assert.deepEqual(flatUpdates, [[2, 1, 3, 4], []]);

    const laneUpdates: number[][] = [];
    await renderBoard(
      { subgroup: 'priority' },
      { onSettingsChange: (s) => laneUpdates.push(s.statusOrder) },
    );
    const laneHeaders = sortableHeaders();
    layoutHorizontally(laneHeaders, { rtl: true });

    await keyboardDrag(laneHeaders[0], 'ArrowLeft', 2);
    assert.deepEqual(laneUpdates, [[2, 3, 1, 4]]);
  });

  it('reaches both ends of an RTL board that scrolls sideways with the keyboard', async () => {
    const updates: number[][] = [];
    await renderBoard({}, { onSettingsChange: (s) => updates.push(s.statusOrder) });

    const area = document.querySelector<HTMLElement>('[data-board-area]')!;
    let scrollLeft = 0;
    area.style.direction = 'rtl';
    area.style.overflowX = 'auto';
    area.getBoundingClientRect = () => makeRect(0, 0, 900, 400);
    Object.defineProperty(area, 'scrollLeft', {
      get: () => scrollLeft,
      set: (value: number) => {
        scrollLeft = Math.max(-528, Math.min(0, value));
      },
    });
    const layoutHeaders = () => {
      const headers = sortableHeaders();
      headers.forEach((el, index) => {
        const rect = () => makeRect(552 - index * 360 - scrollLeft, 0, 348, 400);
        el.getBoundingClientRect = rect;
        el.closest('[data-board-row] > div')!.getBoundingClientRect = rect;
      });
      return headers;
    };

    await keyboardDrag(layoutHeaders()[0], 'ArrowLeft', 3);
    assert.deepEqual(updates.pop(), [2, 3, 4, 1]);
    assert.equal(scrollLeft, -528);

    await keyboardDrag(layoutHeaders()[3], 'ArrowRight', 3);
    assert.deepEqual(updates.pop(), []);
    assert.equal(scrollLeft, 0);
  });

  it('does not move a column dropped outside the board', async () => {
    const updates: number[][] = [];
    await renderBoard({}, { onSettingsChange: (s) => updates.push(s.statusOrder) });

    const area = document.querySelector('[data-board-area]') as HTMLElement;
    area.getBoundingClientRect = () => makeRect(200, 0, 1440, 400);
    const headers = sortableHeaders();
    layoutHorizontally(headers, { offsetLeft: 200 });

    // Dragging over Todo and then releasing on the sidebar (left of the board) must not move it.
    await mouseDrag(headers[0], { x: 250, y: 20 }, [
      { x: 260, y: 20 },
      { x: 650, y: 20 },
      { x: 40, y: 20 },
    ]);
    assert.deepEqual(updates, []);

    // Releasing inside the board over Todo moves Backlog after Todo.
    await mouseDrag(headers[0], { x: 250, y: 20 }, [
      { x: 260, y: 20 },
      { x: 650, y: 20 },
    ]);
    assert.deepEqual(updates, [[2, 1, 3, 4]]);
  });

  it('drags state columns on SwimlaneBoard and disables it when readOnly, read-only member, or non-status', async () => {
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

    await renderBoard({ subgroup: 'priority' }, { canEdit: false });
    assert.equal(sortableHeaders().length, 0);

    await renderBoard({ group: 'priority', subgroup: 'status' });
    assert.equal(sortableHeaders().length, 0);
  });
});
