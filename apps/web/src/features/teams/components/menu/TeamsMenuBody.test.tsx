import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { TooltipProvider } from '@/components/ui/tooltip';
import { qk } from '@/services/queryKeys';
import approvals from '../../../../../messages/en/approvals.json';
import common from '../../../../../messages/en/common.json';
import meta from '../../../../../messages/en/meta.json';
import nav from '../../../../../messages/en/nav.json';
import sections from '../../../../../messages/en/sections.json';
import releases from '../../../../../messages/en/releases.json';
import teamsText from '../../../../../messages/en/teams.json';

// The menu opens on the sections of the page behind it. An entry with sections of its own shows
// them without leaving the page; a link to a page closes the menu.

const workspace = (id: number, name: string, more?: Partial<WorkspaceSummary>) =>
  ({ id, name, slug: name.toLowerCase(), role: 'owner', canCreateTeam: true, ...more }) as never;
const team = (id: number, name: string) =>
  ({
    id,
    name,
    ref: name.toLowerCase(),
    workspaceId: 1,
    workspaceSlug: 'acme',
    role: 'owner',
    via: 'member',
  }) as unknown as Team;

const acme: WorkspaceSummary = workspace(1, 'Acme');
const studio: WorkspaceSummary = workspace(2, 'Studio');
const closed: WorkspaceSummary = workspace(3, 'Closed', { locked: true });
const ops = team(5, 'Ops');
const design = team(6, 'Design');

const globals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let closes: number;
let createdIn: number[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  // jsdom cannot navigate; the menu is asked only whether it closes.
  dom.window.document.addEventListener('click', (event) => event.preventDefault());
  const values = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    fetch: async () => Response.json(null),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  closes = 0;
  createdIn = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.workspaces, [acme, studio, closed]);
  for (const { id } of [ops, design]) client.setQueryData(qk.team(id), { permissions: null });
});

afterEach(async () => {
  act(() => root.unmount());
  client.clear();
  // useDocumentTitle still answers the change of the title.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function open(pathname: string, routeTeam: Team | null = null) {
  const { default: TeamsMenuBody } = await import('./TeamsMenuBody');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const router = { push() {}, replace() {}, prefetch() {} };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value={pathname}>
          <QueryClientProvider client={client}>
            <NextIntlClientProvider
              locale="en"
              messages={{ approvals, common, meta, nav, releases, sections, teams: teamsText }}
              timeZone="UTC"
            >
              <TooltipProvider>
                <TeamsMenuBody
                  workspaces={[acme, studio, closed]}
                  teams={[ops, design]}
                  isPending={false}
                  routeWorkspace={acme}
                  routeTeam={routeTeam}
                  onCreateTeam={(id) => createdIn.push(id)}
                  onClose={() => closes++}
                />
              </TooltipProvider>
            </NextIntlClientProvider>
          </QueryClientProvider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
}

const shown = () =>
  [...document.querySelectorAll<HTMLElement>('a, button')].filter((el) => !el.closest('[hidden]'));
const entry = (label: string) =>
  shown().find((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').startsWith(label));
async function pick(label: string) {
  const el = entry(label);
  assert.ok(el, `no ${label}`);
  await act(async () => el.click());
}

it('opens on the sections of the open team and steps back to its workspace', async () => {
  await open('/acme/ops/settings/projects', ops);
  assert.ok(entry('Project roles'));
  assert.ok(!entry('Audit log'));

  const back = shown().filter((el) => el.textContent === 'Acme');
  await act(async () => back[0].click());

  assert.ok(entry('Audit log'));
  assert.ok(entry('Back to app'));
  assert.equal(closes, 0);
});

it('shows the sections of a team without leaving the page, and the list as it was after it', async () => {
  await open('/acme/settings/audit-log');
  await pick('Your teams');
  await pick('Design');
  assert.equal(entry(releases.title)?.getAttribute('href'), '/acme/design/settings/releases');
  assert.equal(entry('Project roles')?.getAttribute('href'), '/acme/design/settings/roles');
  assert.equal(closes, 0);

  await act(async () =>
    shown()
      .find((el) => el.textContent === 'Acme')!
      .click(),
  );
  assert.ok(entry('Ops'));

  await pick('Design');
  await pick('Project roles');
  assert.equal(closes, 1);
});

it('opens on the sections of Settings while one of them is the page', async () => {
  await open('/acme/settings/managers');
  assert.equal(entry('Managers')?.getAttribute('aria-current'), 'page');

  await act(async () =>
    shown()
      .find((el) => el.textContent === 'Acme')!
      .click(),
  );
  await pick('AI Team');
  assert.ok(entry('AI usage'));
  assert.equal(closes, 0);
});

it('shows the menu of another workspace and opens a locked one as a page', async () => {
  await open('/acme/settings/audit-log');
  await pick('Studio');
  assert.equal(entry('Audit log')?.getAttribute('href'), '/studio/settings/audit-log');
  assert.equal(closes, 0);

  await pick('New team');
  assert.deepEqual(createdIn, [2]);
  assert.equal(closes, 1);

  await pick('Closed');
  assert.equal(closes, 2);
});
