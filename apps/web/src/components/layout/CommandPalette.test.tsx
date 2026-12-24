import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { CommandSection } from '@/utils/commands';
import palette from '../../../messages/en/palette.json';
import common from '../../../messages/en/common.json';
import documents from '../../../messages/en/documents.json';
import initiatives from '../../../messages/en/initiatives.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'localStorage',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const hit = {
  sequenceNumber: 1,
  columnId: 1,
  typeId: null,
  initiativeId: null,
  cycleId: null,
  parentId: null,
  column: { name: 'Todo', stateType: 'unstarted', color: '#6b7280' },
  assigneeUserId: null,
  assignee: null,
  delegateUserId: null,
  priority: null,
  dueDate: null,
  labelIds: [],
  archived: false,
  source: null,
  snippet: null,
};
const currentHit = { ...hit, id: 1, identifier: 'MKT-1', title: 'Launch plan' };
const otherHit = {
  ...hit,
  id: 2,
  identifier: 'OPS-1',
  title: 'Launch runbook',
  projectId: 2,
  projectRef: 'eng.OPS',
  projectKey: 'OPS',
  projectName: 'Operations',
  teamName: 'Engineering',
};

const projects = [
  {
    id: 1,
    ref: 'eng.MKT',
    key: 'MKT',
    name: 'Marketing site',
    teamId: 10,
    teamName: 'Marketing',
    workspaceSlug: '',
    documentsEnabled: true,
  },
  {
    id: 2,
    ref: 'eng.OPS',
    key: 'OPS',
    name: 'Operations',
    teamId: 20,
    teamName: 'Engineering',
    workspaceSlug: '',
    documentsEnabled: true,
  },
];
const workspaces = [{ id: 1, slug: 'acme', name: 'Acme', locked: false }];
const teams = [{ id: 20, name: 'Engineering', ref: 'eng', workspaceId: 1 }];
const page = {
  icon: null,
  isPrivate: false,
  isFavorite: false,
  workspaceId: 1,
  teamId: 10,
  projectId: 1,
};
const projectPage = { ...page, id: 31, title: 'Launch checklist' };
const teamPage = { ...page, id: 32, title: 'Launch handbook', teamId: 20, projectId: null };
const workspacePage = { ...page, id: 33, title: 'Launch policy', teamId: null, projectId: null };
const otherInitiative = { id: 7, title: 'Launch in Europe', workspaceId: 1, teamId: 20 };
const currentInitiative = { id: 8, title: 'Launch week', workspaceId: 1, teamId: 10 };
const globalInitiative = { id: 9, title: 'Launch in 2027', workspaceId: 1, teamId: null };

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let requests: URL[];
let initiativeHits: unknown[];
let currentHits: unknown[];
let held: Promise<void> | null;
let heldCurrent: Promise<void> | null;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let pageHits: unknown[];
let pushed: string[];

const allProjectRequests = () => requests.filter((url) => url.pathname === '/issues/search');
const projectRequests = () =>
  requests.filter(
    (url) => url.pathname !== '/issues/search' && url.pathname.endsWith('/issues/search'),
  );
const initiativeRequests = () => requests.filter((url) => url.pathname === '/initiatives/search');
const pageRequests = () =>
  requests.filter((url) => url.pathname === '/workspaces/1/documents/search');
const pageRows = () => [
  ...document.querySelectorAll<HTMLElement>('[cmdk-item][data-value^="document-hit:"]'),
];
const initiativeRows = () =>
  [...document.querySelectorAll('[cmdk-item][data-value^="initiative-hit:"]')].map(
    (el) => el.textContent,
  );
const headings = () =>
  [...document.querySelectorAll('[cmdk-group-heading]')].map((el) => el.textContent);
const issueRows = () =>
  [...document.querySelectorAll('[cmdk-item][data-value^="issue-hit:"]')].map(
    (el) => el.textContent,
  );
const commandRows = () =>
  [...document.querySelectorAll('[cmdk-item]:not([data-value*="-hit:"])')].map(
    (el) => el.textContent,
  );
const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')];

async function settle(ms = 0) {
  await act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
}

async function render(
  project: { key: string; id: number } | null,
  sections: CommandSection[] = [],
) {
  const { default: CommandPalette } = await import('./CommandPalette');
  await act(async () =>
    root.render(
      <AppRouterContext.Provider
        value={{ push: (href: string) => pushed.push(href), prefetch() {} } as never}
      >
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            messages={{ palette, common, documents, initiatives }}
            timeZone="UTC"
          >
            <CommandPalette
              open
              onOpenChange={() => {}}
              sections={sections}
              currentProjectKey={project?.key ?? null}
              currentProjectId={project?.id ?? null}
              onOpenIssue={() => {}}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
  await settle();
}

// Types into the search input the way React sees a keystroke, then waits out the
// palette's debounce and the requests it sends.
async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await settle(300);
  await settle(20);
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/eng/MKT',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  requests = [];
  held = null;
  heldCurrent = null;
  initiativeHits = [];
  currentHits = [currentHit];
  pageHits = [];
  pushed = [];
  Object.defineProperties(globalThis, {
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
    fetch: {
      configurable: true,
      value: async (input: string | URL) => {
        const url = new URL(String(input));
        requests.push(url);
        if (url.pathname === '/issues/search') {
          await held;
          return Response.json([otherHit]);
        }
        if (url.pathname.endsWith('/issues/search')) {
          await heldCurrent;
          return Response.json(currentHits);
        }
        if (url.pathname === '/initiatives/search') return Response.json(initiativeHits);
        if (url.pathname === '/projects') return Response.json(projects);
        if (url.pathname === '/workspaces') return Response.json(workspaces);
        if (url.pathname === '/teams') return Response.json(teams);
        if (url.pathname === '/workspaces/1/documents/search') return Response.json(pageHits);
        return Response.json(null);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  // Better Auth's stores dispose their browser listeners one second after unmount.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('CommandPalette search scope', () => {
  it('searches every project by default, below the open one', async () => {
    await render({ key: 'eng.MKT', id: 1 });
    assert.deepEqual(
      tabs().map((tab) => [tab.textContent, tab.getAttribute('aria-selected')]),
      [
        ['This project', 'false'],
        ['All projects', 'true'],
      ],
    );

    await type('launch');
    assert.equal(allProjectRequests()[0]!.searchParams.get('excludeProjectId'), '1');
    assert.equal(projectRequests()[0]!.searchParams.get('allProjects'), 'true');
    assert.deepEqual(headings(), ['Issues', 'Engineering / OperationsOPS']);
  });

  it('searches only the open project once narrowed, and remembers the choice', async () => {
    await render({ key: 'eng.MKT', id: 1 });
    await act(async () => tabs()[0]!.click());
    await type('launch');

    assert.equal(allProjectRequests().length, 0);
    assert.equal(projectRequests()[0]!.searchParams.has('allProjects'), false);
    assert.deepEqual(headings(), ['Issues']);
    assert.equal(localStorage.getItem('command-palette:search-scope'), 'current');
  });

  it('searches every project with no switch when no project is open', async () => {
    localStorage.setItem('command-palette:search-scope', 'current');
    await render(null);
    assert.equal(tabs().length, 0);

    await type('launch');
    assert.equal(allProjectRequests()[0]!.searchParams.has('excludeProjectId'), false);
    assert.deepEqual(headings(), ['Engineering / OperationsOPS']);
  });

  it('adds no group for the other projects while they are still searching', async () => {
    held = new Promise(() => {});
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');
    assert.deepEqual(headings(), ['Issues']);
  });

  it('shows no other group before the issues of every project arrive, with no project open', async () => {
    held = new Promise(() => {});
    initiativeHits = [otherInitiative];
    await render(null);
    await type('launch');
    assert.deepEqual(headings(), ['Issues']);
  });

  it('shows one searching row, and nothing below it, until the first issues arrive', async () => {
    heldCurrent = new Promise(() => {});
    initiativeHits = [currentInitiative];
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');
    assert.deepEqual(headings(), ['Issues']);
    assert.deepEqual(issueRows(), ['Searching…']);
  });

  it('adds no searching row on the next keystroke after an empty answer', async () => {
    currentHits = [];
    initiativeHits = [currentInitiative];
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');
    assert.deepEqual(headings(), ['Initiatives', 'Engineering / OperationsOPS']);

    heldCurrent = new Promise(() => {});
    held = new Promise(() => {});
    await type('launch w');
    assert.deepEqual(headings(), ['Initiatives', 'Engineering / OperationsOPS']);
  });

  it('starts a new search without the hits of the one before', async () => {
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');
    assert.deepEqual(issueRows(), ['Launch planMKT-1']);

    await type('');
    heldCurrent = new Promise(() => {});
    held = new Promise(() => {});
    await type('budget');
    assert.deepEqual(issueRows(), ['Searching…']);
  });
});

describe('CommandPalette initiative search', () => {
  it("lists every team's initiatives with their lead team, the open project's team first, between the issue groups", async () => {
    initiativeHits = [otherInitiative, globalInitiative, currentInitiative];
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');

    assert.equal(initiativeRequests()[0]!.searchParams.get('q'), 'launch');
    assert.equal(initiativeRequests()[0]!.searchParams.has('projectId'), false);
    assert.deepEqual(headings(), ['Issues', 'Initiatives', 'Engineering / OperationsOPS']);
    assert.deepEqual(initiativeRows(), [
      'Launch weekMarketing',
      'Launch in EuropeEngineering',
      'Launch in 2027Global',
    ]);
  });

  it('searches only the open project once narrowed', async () => {
    initiativeHits = [currentInitiative];
    await render({ key: 'eng.MKT', id: 1 });
    await act(async () => tabs()[0]!.click());
    await type('launch');

    assert.equal(initiativeRequests()[0]!.searchParams.get('projectId'), '1');
    assert.deepEqual(headings(), ['Issues', 'Initiatives']);
  });

  it('searches every project when no project is open', async () => {
    initiativeHits = [otherInitiative];
    await render(null);
    await type('launch');

    assert.equal(initiativeRequests()[0]!.searchParams.has('projectId'), false);
    assert.deepEqual(headings(), ['Initiatives', 'Engineering / OperationsOPS']);
  });

  it('keeps its place between the issue groups when it appears later', async () => {
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');
    assert.deepEqual(headings(), ['Issues', 'Engineering / OperationsOPS']);

    initiativeHits = [currentInitiative];
    await type('launch week');
    assert.deepEqual(headings(), ['Issues', 'Initiatives', 'Engineering / OperationsOPS']);
  });

  it('shows no group when nothing matches', async () => {
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');

    assert.equal(initiativeRequests().length, 1);
    assert.deepEqual(headings(), ['Issues', 'Engineering / OperationsOPS']);
  });
});

describe('CommandPalette Docs pages', () => {
  it('searches the pages of every Docs in the workspace, the open project first, tagging the others', async () => {
    pageHits = [workspacePage, teamPage, projectPage];
    await render({ key: 'eng.MKT', id: 1 });
    await type('launch');

    assert.equal(pageRequests()[0]!.searchParams.get('q'), 'launch');
    assert.equal(pageRequests()[0]!.searchParams.get('projects'), '1,2');
    const rows = pageRows().map((row) => row.textContent);
    assert.equal(rows[0], 'Launch checklist');
    assert.ok(rows.includes('Launch policyAcme'));
    assert.ok(
      rows.some((row) => row?.startsWith('Launch handbook') && row.endsWith('Engineering')),
    );
  });

  it('opens a team page and a workspace page under Home', async () => {
    pageHits = [teamPage, workspacePage];
    await render(null);
    await type('launch');

    await act(async () => pageRows()[0]!.click());
    assert.match(pushed[0]!, /\/docs\/team\/eng\/32$/);
    await type('launch');
    await act(async () => pageRows()[1]!.click());
    assert.match(pushed[1]!, /\/docs\/workspace\/33$/);
  });

  it('searches no other Docs once narrowed to the open project', async () => {
    pageHits = [teamPage];
    await render({ key: 'eng.MKT', id: 1 });
    await act(async () => tabs()[0]!.click());
    await type('launch');

    assert.equal(pageRequests().length, 0);
    assert.equal(pageRows().length, 0);
  });
});

describe('CommandPalette command search', () => {
  const commands = (...items: [id: string, label: string, keywords?: string][]) => [
    {
      id: 'sections',
      heading: 'Sections',
      items: items.map(([id, label, keywords]) => ({ id, label, keywords })),
    },
  ];
  const sections = commands(
    ['nav.settings.general', 'General', 'settings Project'],
    ['nav.god.users', 'God mode: Users', 'instance admin'],
    ['nav.god.teams', 'God mode: Teams', 'instance admin'],
    ['nav.members', 'Members', 'team people invite'],
  );

  for (const query of [
    'god mode user',
    'gm users',
    'GOD-MODE users',
    'users mode',
    'godmode usr',
  ]) {
    it(`finds "God mode: Users" by "${query}"`, async () => {
      await render(null, sections);
      await type(query);
      assert.deepEqual(commandRows(), ['God mode: Users']);
    });
  }

  it('ranks exact, prefix, substring, every word, keyword and then letter matches', async () => {
    await render(
      null,
      commands(
        ['a', 'Agent bridge in teams'],
        ['b', 'Members', 'agent bin'],
        ['c', 'Bin of the agent'],
        ['d', 'New agent bin'],
        ['e', 'Agent bins'],
        ['f', 'Agent bin'],
      ),
    );
    await type('agent bin');
    assert.deepEqual(commandRows(), [
      'Agent bin',
      'Agent bins',
      'New agent bin',
      'Bin of the agent',
      'Members',
      'Agent bridge in teams',
    ]);
  });

  it('finds a command by its keywords and by the words of its id', async () => {
    await render(null, commands(['nav.members', 'Участники', 'people invite']));
    await type('invite');
    assert.deepEqual(commandRows(), ['Участники']);
    await type('members');
    assert.deepEqual(commandRows(), ['Участники']);
  });

  for (const query of ['xqzw', 'oms', 'nv gd', 'god mode billing', '...']) {
    it(`finds nothing by "${query}"`, async () => {
      await render(null, sections);
      await type(query);
      assert.deepEqual(commandRows(), []);
    });
  }

  for (const [label, query] of [
    ['Режим администратора: Пользователи', 'режим польз'],
    ['管理模式：用户', '管理模式 用户'],
    ['God mode : Général', 'god mode general'],
    ['Yönetici Modu: İş türleri', 'yonetici is'],
  ] as const) {
    it(`finds "${label}" by "${query}"`, async () => {
      await render(null, commands(['nav.god.x', label], ['nav.inbox', 'Inbox']));
      await type(query);
      assert.deepEqual(commandRows(), [label]);
    });
  }

  const restoreSections = commands(['nav.repositories', 'Repositories'], ['nav.inbox', 'Inbox']);
  const itemRows = () => [...document.querySelectorAll('[cmdk-item]')].map((el) => el.textContent);
  const selectedRow = () =>
    document.querySelector('[cmdk-item][data-selected="true"]')?.textContent;

  it('keeps every server result, in server order, above a command matched only by letters', async () => {
    currentHits = [
      { ...currentHit, title: 'Restore a backup' },
      { ...currentHit, id: 3, identifier: 'MKT-3', title: 'Repositories' },
    ];
    initiativeHits = [currentInitiative];
    pageHits = [projectPage];
    await render({ key: 'eng.MKT', id: 1 }, restoreSections);
    await type('restore');
    assert.deepEqual(itemRows(), [
      'Restore a backupMKT-1',
      'RepositoriesMKT-3',
      'Launch checklist',
      'Launch weekMarketing',
      'Launch runbookOPS-1',
      'Repositories',
    ]);
    assert.equal(selectedRow(), 'Restore a backupMKT-1');
  });

  it('selects the first issue when it arrives after a command matched only by letters', async () => {
    let answer = () => {};
    heldCurrent = new Promise((resolve) => (answer = resolve));
    await render({ key: 'eng.MKT', id: 1 }, restoreSections);
    await type('restore');
    await act(async () => answer());
    await settle(20);
    assert.equal(itemRows()[0], 'Launch planMKT-1');
    assert.equal(selectedRow(), 'Launch planMKT-1');
  });

  it('keeps every server result below a command matched by words', async () => {
    await render({ key: 'eng.MKT', id: 1 }, sections);
    await type('users mode');
    assert.deepEqual(itemRows(), ['God mode: Users', 'Launch planMKT-1', 'Launch runbookOPS-1']);
    assert.equal(selectedRow(), 'God mode: Users');
  });
});
