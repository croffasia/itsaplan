import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type {
  ApiDocsSettings,
  InstanceAuthSettingsPatch,
  InstanceEmailSettingsPatch,
} from '@/lib/api/endpoints/god';
import { qk } from '@/services/queryKeys';

// The sign-in config and the API docs entry are kept for minutes. A god mode save that
// changes them marks them stale, so god's own session reads the new value at once.

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let saves: typeof import('./god.service');
let mutate: {
  auth: (patch: InstanceAuthSettingsPatch) => Promise<unknown>;
  email: (patch: InstanceEmailSettingsPatch) => Promise<unknown>;
  apiDocs: (body: ApiDocsSettings) => Promise<unknown>;
};
const replaced = ['window', 'document', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;

const stale = (queryKey: readonly unknown[]) => client.getQueryState(queryKey)?.isInvalidated;

beforeEach(async () => {
  originals = new Map(replaced.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    fetch: {
      configurable: true,
      value: async (_input: RequestInfo | URL, init?: RequestInit) =>
        Response.json({ inviteSearch: false, ...JSON.parse(String(init?.body ?? '{}')) }),
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(qk.authConfig, { emailPassword: true, magicLink: false });
  client.setQueryData(qk.apiDocsVisibility, { visible: false });
  saves = await import('./god.service');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(dom.window.document.querySelector('#root')!);
  function Probe() {
    const auth = saves.useUpdateInstanceAuthSettings();
    const email = saves.useUpdateInstanceEmailSettings();
    const apiDocs = saves.useUpdateInstanceApiDocsSettings();
    mutate = { auth: auth.mutateAsync, email: email.mutateAsync, apiDocs: apiDocs.mutateAsync };
    return null;
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  // React Query notifies on a timer; let it run while this window still exists.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('god mode saves and the queries other screens keep', () => {
  it('marks the sign-in config stale after the authentication settings are saved', async () => {
    await act(async () => {
      await mutate.auth({ emailPassword: false });
    });

    assert.equal(stale(qk.authConfig), true);
  });

  it('marks the sign-in config stale after the mail provider is saved', async () => {
    await act(async () => {
      await mutate.email({ from: 'planner@example.test' });
    });

    assert.equal(stale(qk.authConfig), true);
  });

  it('marks the API docs entry stale after the API docs audience is saved', async () => {
    await act(async () => {
      await mutate.apiDocs({ audience: 'everyone' });
    });

    assert.equal(stale(qk.apiDocsVisibility), true);
  });
});
