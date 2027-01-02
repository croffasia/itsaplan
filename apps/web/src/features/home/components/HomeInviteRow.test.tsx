import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { toast, type ToastT } from 'sonner';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import type { ReceivedInvite } from '@/lib/api/endpoints/invites';
import home from '../../../../messages/en/home.json';
import teams from '../../../../messages/en/teams.json';

const invite: ReceivedInvite = {
  token: 'tok-1',
  workspaceId: 2,
  workspaceName: 'Acme',
  workspaceColor: null,
  workspaceImage: null,
  teamName: 'Ops',
  teamImage: null,
  projectKey: null,
  projectName: null,
  teamRole: 'member',
  role: null,
  roleName: null,
  invitedByName: 'Bob',
  createdAt: new Date().toISOString(),
  expiresAt: null,
};

const globals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let pushed: string[];

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  pushed = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    Element: { configurable: true, value: dom.window.Element },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async () =>
        Response.json({
          teamName: 'Ops',
          teamRef: 'ops',
          workspaceSlug: 'acme',
          projectKey: null,
          projectName: null,
          role: null,
        }),
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { default: HomeInviteRow } = await import('./HomeInviteRow');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const router = {
    push: (path: string) => pushed.push(path),
    replace() {},
    refresh() {},
    back() {},
    forward() {},
    prefetch() {},
  };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ home, teams }} timeZone="UTC">
            <RelativeTimeProvider>
              <ul>
                <HomeInviteRow invite={invite} />
              </ul>
            </RelativeTimeProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
});

afterEach(() => {
  toast.dismiss();
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('opens the workspace of an accepted team invitation', async () => {
  const accept = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === home.invites.accept,
  );
  assert.ok(accept);
  await act(async () => {
    accept.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  const joined = toast
    .getToasts()
    .find((one): one is ToastT => !('dismiss' in one) && one.type === 'success');
  const action = joined?.action as { label: string; onClick: () => void } | undefined;
  assert.equal(action?.label, home.invites.open);
  act(() => action!.onClick());

  assert.deepEqual(pushed, ['/acme']);
});
