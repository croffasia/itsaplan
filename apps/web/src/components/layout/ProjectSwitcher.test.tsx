import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import { teamAllProjects, type AllProjectsScope } from '@/utils/paths';
import { qk } from '@/services/queryKeys';
import nav from '../../../messages/en/nav.json';
import common from '../../../messages/en/common.json';
import teams from '../../../messages/en/teams.json';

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
  'HTMLFormElement',
  'HTMLSelectElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'localStorage',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const projects: Project[] = Array.from({ length: 20 }, (_, index) => ({
  id: index + 1,
  teamId: 1,
  teamName: 'Engineering',
  teamRef: 'eng',
  key: `P${String(index + 1).padStart(2, '0')}`,
  ref: `eng.P${String(index + 1).padStart(2, '0')}`,
  name: `Project ${index + 1}`,
  description: '',
  mcpEnabled: true,
  teamMcpEnabled: true,
  initiativesEnabled: true,
  dashboardsEnabled: true,
  documentsEnabled: true,
  notesEnabled: true,
  cyclesEnabled: true,
  subtasksEnabled: true,
  checklistsEnabled: true,
  issueStatsEnabled: true,
  availableFeatures: [],
  pointsEstimateEnabled: false,
  timeEstimateEnabled: false,
  timeLoggingEnabled: false,
  requireClosedChecklists: false,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  isFavorite: true,
}));

function team(id: number, workspaceId: number): Team {
  return {
    id,
    workspaceId,
    name: `Team ${id}`,
    slug: null,
    ref: String(id),
    mcpEnabled: true,
    role: 'owner',
    via: 'member',
    source: 'invite',
    joinedAt: '2026-01-01T00:00:00Z',
    projectCount: 0,
    memberCount: 1,
    ownerCount: 1,
    roleCount: 0,
    integrationCount: 0,
    agentCount: 0,
    skillCount: 0,
    toolCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let selections: string[];
let opened: AllProjectsScope[];
let listed: Project[];
let searches: URLSearchParams[];
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  assert.ok(found, selector);
  return found;
}

async function click(selector: string) {
  await act(async () => element(selector).click());
}

async function settle(ms = 0) {
  await act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
}

async function clickButton(text: string) {
  const button = [...document.querySelectorAll<HTMLElement>('nav button')].find((entry) =>
    entry.textContent?.includes(text),
  );
  assert.ok(button, text);
  await act(async () => button.click());
  await settle();
}

// The search route, answered from the projects the test renders with.
function searchProjects(url: URL) {
  const params = url.searchParams;
  searches.push(params);
  const flag = (name: string, value?: boolean) =>
    !params.has(name) || Boolean(value) === (params.get(name) === 'true');
  const ids = params.get('ids')?.split(',').map(Number);
  const teams = client.getQueryData<Team[]>(qk.teams) ?? [];
  const items = listed.filter(
    (project) =>
      flag('favorite', project.isFavorite) &&
      flag('hidden', project.isHidden) &&
      (!ids || ids.includes(project.id)) &&
      (!params.has('teamId') || project.teamId === Number(params.get('teamId'))) &&
      (!params.has('workspaceId') ||
        teams.find((team) => team.id === project.teamId)?.workspaceId ===
          Number(params.get('workspaceId'))),
  );
  return Response.json({ items, total: items.length, page: 1, pageSize: 30 });
}

async function key(target: HTMLElement, value: string) {
  await act(async () => {
    target.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render(
  mobile = true,
  items = projects,
  allProjects: AllProjectsScope | null = null,
) {
  listed = items;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: mobile ? 390 : 1280 });
  const { Sidebar, SidebarProvider, SidebarTrigger } = await import('@/components/ui/sidebar');
  const { default: ProjectSwitcher } = await import('./ProjectSwitcher');
  const { RelativeTimeProvider } = await import('@/context/relativeTimeContext');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ nav, common, teams }} timeZone="UTC">
          <RelativeTimeProvider>
            <SidebarProvider>
              <SidebarTrigger />
              <Sidebar>
                <ProjectSwitcher
                  projects={items}
                  currentProjectKey={allProjects ? null : 'eng.P01'}
                  allProjects={allProjects}
                  allProjectsName={allProjects ? 'Team 1' : null}
                  onSelectProject={(key) => selections.push(key)}
                  onOpenAllProjects={(scope) => opened.push(scope)}
                />
              </Sidebar>
            </SidebarProvider>
          </RelativeTimeProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  if (mobile) await click('[data-slot="sidebar-trigger"]');
  await click('[data-slot="popover-trigger"]');
  await settle();
}

function touch(target: HTMLElement, type: 'touchstart' | 'touchmove', y: number) {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'changedTouches', { value: [{ clientX: 20, clientY: y }] });
  Object.defineProperty(event, 'touches', { value: [{ clientX: 20, clientY: y }] });
  act(() => target.dispatchEvent(event));
  return event;
}

function scrollableList() {
  const list = element('[data-slot="command-list"]');
  // jsdom has no layout engine, so supply the dimensions of an overflowing list.
  Object.defineProperties(list, {
    scrollHeight: { configurable: true, value: 1000 },
    clientHeight: { configurable: true, value: 200 },
  });
  list.style.overflowY = 'auto';
  list.scrollTop = 100;
  // jsdom creates a selection on focus, which RemoveScroll treats as a text drag.
  window.getSelection()?.removeAllRanges();
  return list;
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/eng/P01',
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
        return url.pathname === '/projects/search' ? searchProjects(url) : Response.json(null);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  window.matchMedia = (query) => ({
    matches: window.innerWidth < 768,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => true,
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  selections = [];
  opened = [];
  searches = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.teams, []);
  client.setQueryData(qk.workspaces, []);
  const { createRoot } = await import('react-dom/client');
  root = createRoot(element('#root'));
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

describe('ProjectSwitcher', () => {
  it('allows a swipe that starts on a project inside the mobile sidebar', async () => {
    await render();
    const list = scrollableList();
    const row = element('[data-value="project-2"]');
    assert.equal(element('[data-slot="sidebar"]').contains(list), false);
    touch(row, 'touchstart', 200);
    assert.equal(touch(row, 'touchmove', 140).defaultPrevented, false);
    touch(row, 'touchstart', 140);
    assert.equal(touch(row, 'touchmove', 200).defaultPrevented, false);
    assert.deepEqual(selections, []);
  });

  it('contains mobile scrolling at both ends of the list', async () => {
    await render();
    const list = scrollableList();
    const row = element('[data-value="project-2"]');
    list.scrollTop = 0;
    touch(row, 'touchstart', 140);
    assert.equal(touch(row, 'touchmove', 200).defaultPrevented, true);
    list.scrollTop = 800;
    touch(row, 'touchstart', 200);
    assert.equal(touch(row, 'touchmove', 140).defaultPrevented, true);
    assert.deepEqual(selections, []);
  });

  it('opens on mobile without focusing the search field and still selects on a tap', async () => {
    await render();
    assert.equal(document.activeElement, element('[data-slot="popover-content"]'));
    await click('[data-value="project-2"]');
    assert.deepEqual(selections, ['eng.P02']);
    assert.equal(document.querySelector('[data-slot="popover-content"]'), null);
  });

  it('focuses search on desktop and allows keyboard selection', async () => {
    await render(false);
    const input = element('[data-slot="command-input"]');
    assert.equal(document.activeElement, input);
    assert.equal(document.body.style.pointerEvents, '');
    scrollableList();
    touch(input, 'touchstart', 200);
    assert.equal(touch(input, 'touchmove', 140).defaultPrevented, false);
    await key(input, 'ArrowDown');
    await key(input, 'Enter');
    assert.deepEqual(selections, ['eng.P02']);
  });

  it('keeps the picker scrollable after closing the sort selector', async () => {
    await render();
    const trigger = element('[data-slot="select-trigger"]');
    await key(trigger, 'ArrowDown');
    await key(element('[data-slot="select-content"]'), 'Escape');
    assert.equal(document.querySelector('[data-slot="select-content"]'), null);
    assert.equal(document.activeElement, trigger);
    scrollableList();
    const row = element('[data-value="project-2"]');
    touch(row, 'touchstart', 200);
    assert.equal(touch(row, 'touchmove', 140).defaultPrevented, false);
    assert.deepEqual(selections, []);
  });

  it('lists the projects of the workspace picked in the list', async () => {
    client.setQueryData(qk.teams, [team(1, 1), team(2, 2)]);
    client.setQueryData(qk.workspaces, [
      { id: 1, name: 'Alpha', role: 'owner', color: null },
      { id: 2, name: 'Beta', role: null, color: null },
    ]);
    const other = { ...projects[0]!, id: 21, teamId: 2, key: 'B01', ref: '2.B01' };
    await render(false, [...projects, other]);
    assert.ok(document.querySelector('[data-value="project-1"]'));
    assert.equal(document.querySelector('[data-value="project-21"]'), null);
    await clickButton('Beta');
    assert.ok(document.querySelector('[data-value="project-21"]'));
    assert.equal(document.querySelector('[data-value="project-1"]'), null);
  });

  it("shows a team's visible projects when the team is picked", async () => {
    client.setQueryData(qk.teams, [team(1, 1), team(2, 1)]);
    client.setQueryData(qk.workspaces, [{ id: 1, name: 'Alpha', role: 'owner', color: null }]);
    const other = { ...projects[0]!, id: 21, teamId: 2, key: 'B01', ref: '1.B01' };
    await render(false, [...projects, other]);
    assert.equal(document.querySelector('nav [aria-pressed]')?.textContent, 'Recent');
    await clickButton('Teams');
    await clickButton('Team 2');
    assert.equal(searches.at(-1)?.get('teamId'), '2');
    assert.equal(searches.at(-1)?.get('hidden'), 'false');
    assert.ok(document.querySelector('[data-value="project-21"]'));
    assert.equal(document.querySelector('[data-value="project-1"]'), null);
  });

  it('offers no All projects of a workspace without a kind of scope for it', async () => {
    client.setQueryData(qk.teams, [team(1, 1)]);
    client.setQueryData(qk.workspaces, [{ id: 1, name: 'Alpha', role: 'owner', color: null }]);
    await render(false);
    const rows = [...document.querySelectorAll<HTMLElement>('nav button')];
    assert.equal(
      rows.some((row) => row.textContent?.includes('All projects')),
      false,
    );
  });

  it('opens All projects of a team from the first row of its projects', async () => {
    client.setQueryData(qk.teams, [team(1, 1), team(2, 1)]);
    client.setQueryData(qk.workspaces, [{ id: 1, name: 'Alpha', role: 'owner', color: null }]);
    const other = { ...projects[0]!, id: 21, teamId: 2, key: 'B01', ref: '2.B01' };
    await render(false, [...projects, other]);
    await clickButton('Teams');
    await clickButton('Team 2');
    assert.equal(element('[data-value="all-projects"]').textContent, 'All Team 2 projects');
    await click('[data-value="all-projects"]');
    assert.deepEqual(opened, [teamAllProjects('2')]);
    assert.deepEqual(selections, []);
  });

  it("names a team's All projects in the trigger and opens on that team", async () => {
    client.setQueryData(qk.teams, [team(1, 1), team(2, 1)]);
    client.setQueryData(qk.workspaces, [{ id: 1, name: 'Alpha', role: 'owner', color: null }]);
    await render(false, projects, teamAllProjects('1'));
    assert.match(
      element('[data-slot="popover-trigger"]').textContent ?? '',
      /All projects.*Team 1/,
    );
    assert.equal(searches.at(-1)?.get('teamId'), '1');
    const teamsRow = [...document.querySelectorAll('nav button')].find((button) =>
      button.textContent?.startsWith('Teams'),
    );
    assert.equal(teamsRow?.textContent, 'TeamsTeam 1');
    const all = element('[data-value="all-projects"]');
    assert.equal(all.getAttribute('aria-current'), 'true');
    assert.equal(all.textContent, 'All Team 1 projectsCurrent');
  });

  it('remembers the open project and asks for it among the recent ones', async () => {
    await render(
      false,
      projects.map((project) => ({ ...project, isFavorite: false })),
    );
    assert.equal(localStorage.getItem('project-switcher:anonymous:recent'), '[1]');
    assert.ok(searches.some((params) => params.get('ids') === '1'));
    assert.ok(document.querySelector('[data-value="project-1"]'));
    assert.equal(document.querySelector('[data-value="project-2"]'), null);
  });

  it('searches on the server once typing pauses', async () => {
    await render(false);
    const input = element('[data-slot="command-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'Project 1',
      );
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.equal(
      searches.some((params) => params.has('q')),
      false,
    );
    await settle(300);
    assert.equal(searches.at(-1)?.get('q'), 'Project 1');
  });

  it('closes the picker before its sidebar and releases the scroll lock', async () => {
    await render();
    await key(element('[data-slot="popover-content"]'), 'Escape');
    assert.equal(document.querySelector('[data-slot="popover-content"]'), null);
    // Radix hands focus back to the trigger in a timeout once the content unmounts.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    assert.equal(document.activeElement, element('[data-slot="popover-trigger"]'));
    await key(element('[data-slot="sidebar"]'), 'Escape');
    assert.equal(document.querySelector('[data-mobile="true"]'), null);
    assert.equal(document.body.style.pointerEvents, '');
    touch(document.body, 'touchstart', 200);
    assert.equal(touch(document.body, 'touchmove', 140).defaultPrevented, false);
  });
});
