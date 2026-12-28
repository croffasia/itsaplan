import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import common from '../../../messages/en/common.json';
import nav from '../../../messages/en/nav.json';
import shell from '../../../messages/en/shell.json';
import teamTexts from '../../../messages/en/teams.json';

const fromWindow = [
  'document',
  'navigator',
  'localStorage',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'MutationObserver',
  'Event',
  'CustomEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
const workspace = { id: 1, slug: 'acme', name: 'Acme', locked: false, canCreateTeam: true };
const team = {
  id: 5,
  ref: 'ops',
  name: 'Ops',
  image: null,
  workspaceSlug: 'acme',
  role: 'owner',
  via: 'member',
  projectCount: 0,
};
const project = {
  id: 9,
  ref: 'ops.SUP',
  key: 'SUP',
  name: 'Support',
  teamId: 5,
  teamName: 'Ops',
  teamImage: null,
  workspaceSlug: 'acme',
  isHidden: false,
  isFavorite: false,
};

let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let pushed: string[];
let answers: Record<string, unknown>;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, {
    __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  pushed = [];
  answers = { '/workspaces': [workspace], '/teams': [], '/projects': [] };
  for (const name of fromWindow) {
    const value = dom.window[name];
    // Functions such as getComputedStyle need the window as `this`; classes stay as they are.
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
        const { pathname } = new URL(input instanceof Request ? input.url : String(input));
        if (pathname === '/teams' && init?.method === 'POST') {
          answers['/teams'] = [team];
          return Response.json(team);
        }
        return Response.json(answers[pathname] ?? null);
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const text = () => document.body.textContent ?? '';
const search = () => document.querySelector(`input[placeholder="${nav.findProject}"]`);

async function click(label: string) {
  const button = [...document.querySelectorAll('button')]
    .filter((one) => one.textContent?.endsWith(label))
    .at(-1);
  assert.ok(button, label);
  await act(async () => button.click());
  await settle();
}

async function renderTree() {
  // Radix looks for a document when it loads, so its components are imported after the DOM is set.
  const { SidebarProvider } = await import('@/components/ui/sidebar');
  const { default: SidebarProjectTree } = await import('./SidebarProjectTree');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const router = { push: (path: string) => pushed.push(path), prefetch() {} };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value="/acme">
          <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider
                locale="en"
                messages={{ common, nav, shell, teams: teamTexts }}
                timeZone="UTC"
              >
                <SidebarProvider>
                  <SidebarProjectTree />
                </SidebarProvider>
              </NextIntlClientProvider>
            </QueryClientProvider>
          </PathParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
  await settle();
}

it('creates the first team from the panel and offers its first project there', async () => {
  await renderTree();
  assert.equal(search(), null);
  assert.ok(text().includes(nav.teamHint));

  await click(shell.createTeam);
  const name = document.getElementById('new-team-name') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
      name,
      'Ops',
    );
    name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await click(teamTexts.create.submit);

  assert.deepEqual(pushed, []);
  assert.equal(document.getElementById('new-team-name'), null);
  assert.ok(!text().includes(nav.teamHint));
  assert.ok(text().includes(nav.projectHint));
});

it('says who adds to a team when the user may not create one', async () => {
  answers['/workspaces'] = [{ ...workspace, canCreateTeam: false }];
  await renderTree();

  assert.ok(text().includes(nav.firstTeam.memberTitle));
  assert.ok(text().includes(shell.noTeamsMemberHint));
  assert.ok(!text().includes(shell.createTeam));
});

it('opens the first team to offer a project while the workspace has none', async () => {
  answers['/teams'] = [team, { ...team, id: 6, ref: 'web', name: 'Web' }];
  await renderTree();

  assert.equal(text().split(nav.projectHint).length, 2);
  assert.ok(text().startsWith(nav.teams));
  assert.ok(text().includes(nav.projectPicker.createProject));
});

it('offers the first project of an empty team when it is opened', async () => {
  answers['/teams'] = [team, { ...team, id: 6, ref: 'web', name: 'Web' }];
  answers['/projects'] = [project];
  await renderTree();
  assert.ok(!text().includes(nav.projectHint));

  await click('Web');

  assert.ok(text().includes(nav.projectHint));
});

it('tells a member of a team with no projects of theirs who adds them', async () => {
  answers['/teams'] = [{ ...team, role: 'member' }];
  await renderTree();

  assert.ok(text().includes(shell.noProjectAccessHint));
  assert.ok(!text().includes(nav.projectPicker.createProject));
});

it('offers no first project in a team whose projects the user hid', async () => {
  answers['/teams'] = [{ ...team, projectCount: 1 }];
  answers['/projects'] = [{ ...project, isHidden: true }];
  await renderTree();

  assert.ok(text().includes(nav.projectPicker.allHiddenTitle));
  assert.ok(!text().includes(nav.projectHint));
});

it('tells a member whose projects are all archived who adds them', async () => {
  answers['/teams'] = [{ ...team, role: 'member', projectCount: 1 }];
  await renderTree();

  assert.ok(text().includes(shell.noProjectAccessHint));
});

it('lists the teams of a workspace to its owner who is in none of them', async () => {
  answers['/teams'] = [{ ...team, via: 'workspace' }];
  await renderTree();

  assert.ok(!text().includes(nav.teamHint));
  assert.ok(text().includes('Ops'));
  assert.ok(text().includes(nav.projectHint));
});

it('lists the projects of a team when it is opened', async () => {
  answers['/teams'] = [{ ...team, projectCount: 1 }];
  answers['/projects'] = [project];
  await renderTree();
  await click('Ops');

  assert.ok(search());
  assert.ok(text().includes('Support'));
  assert.ok(!text().includes(nav.projectPicker.createProject));
});

it('creates a team from the plus on the heading, for whoever may', async () => {
  const plus = () => document.querySelector<HTMLElement>(`button[aria-label="${nav.newTeam}"]`);
  answers['/teams'] = [team];
  await renderTree();
  await act(async () => plus()!.click());
  await settle();
  assert.ok(document.getElementById('new-team-name'));

  await act(async () => {
    client.setQueryData(['workspaces'], [{ ...workspace, canCreateTeam: false }]);
  });
  await settle();
  assert.equal(plus(), null);
});
