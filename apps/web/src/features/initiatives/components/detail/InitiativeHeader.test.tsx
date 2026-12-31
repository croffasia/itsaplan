import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import initiatives from '../../../../../messages/en/initiatives.json';
import issue from '../../../../../messages/en/issue.json';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'SVGElement',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const initiative = (editable: boolean): Initiative => ({
  id: 1,
  workspaceId: 1,
  teamId: null,
  team: null,
  projects: [],
  title: 'Launch',
  description: '',
  status: 'active',
  ownerUserId: null,
  owner: null,
  priority: null,
  startDate: null,
  targetDate: null,
  position: 1000,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
  labelIds: [],
  labels: [],
  progress: { completed: 0, canceled: 0, total: 0 },
  health: null,
  favorite: false,
  editable,
  deletable: false,
});

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let restoreSession: () => void;

async function render(shown: Initiative) {
  const { default: InitiativeHeader } = await import('./InitiativeHeader');
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathParamsContext.Provider value={{}}>
          <QueryClientProvider client={client}>
            <NextIntlClientProvider
              locale="en"
              messages={{ common, initiatives, issue }}
              timeZone="UTC"
              onError={() => {}}
            >
              <InitiativeHeader initiative={shown} projectKey={null} />
            </NextIntlClientProvider>
          </QueryClientProvider>
        </PathParamsContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
}

// The header's pickers: every popover trigger but the health explanation.
function pickers() {
  return [...document.querySelectorAll('[aria-haspopup="dialog"]')].filter(
    (el) => el.getAttribute('aria-label') !== initiatives.healthInfo.trigger,
  );
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const auth = await import('@/lib/auth-client');
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: null,
    isPending: false,
    error: null,
  });
  restoreSession = () => session.mockRestore();
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(qk.initiativeOwnerOptions(1), []);
  client.setQueryData(qk.initiativeLabelOptions(1, { initiativeId: 1 }), {
    labels: [],
    groups: [],
  });
  client.setQueryData(qk.initiativePermissions(1), {
    read: true,
    create: false,
    edit: false,
    delete: false,
    createTeams: [],
  });
  client.setQueryData(qk.projects, []);
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  restoreSession();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('InitiativeHeader', () => {
  it('offers its pickers to someone who may edit the initiative', async () => {
    await render(initiative(true));
    assert.ok(pickers().length > 0);
  });

  it('shows the values to a reader, with no picker', async () => {
    await render(initiative(false));
    assert.deepEqual(pickers(), []);
    assert.ok(document.body.textContent?.includes(initiatives.status.active));
  });
});
