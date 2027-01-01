import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import documents from '../../../../messages/en/documents.json';
import common from '../../../../messages/en/common.json';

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
  'HTMLButtonElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'FocusEvent',
  'MutationObserver',
  'getSelection',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let queryClient: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'http://app.test/',
    pretendToBeVisual: true,
  });
  const win = dom.window as unknown as Record<string, unknown>;
  win.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test' };
  for (const name of replacedGlobals) {
    if (name === 'window' || name === 'fetch' || name === 'IS_REACT_ACT_ENVIRONMENT') continue;
    const value = win[name];
    const bound = name.startsWith('get') || name.endsWith('AnimationFrame');
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: bound && typeof value === 'function' ? value.bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: dom.window },
    ResizeObserver: {
      configurable: true,
      writable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  await new Promise((done) => setTimeout(done, 20));
  queryClient.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

// Answers each API path from `routes`, and 404 for any other.
function serve(routes: Record<string, unknown>) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://api.test');
    const body = routes[url.pathname];
    return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200 });
  }) as typeof fetch;
}

async function settle() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((done) => setTimeout(done, 5));
    });
  }
}

async function showDialog(moved: Partial<ProjectDocumentSummary>, parentId: number | null) {
  const { default: DocumentMoveSpaceDialog } = await import('./DocumentMoveSpaceDialog');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ documents, common }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <PathParamsContext.Provider value={{}}>
            <AppRouterContext.Provider value={{ replace() {} } as never}>
              <DocumentMoveSpaceDialog
                spaceKey="acme.MKT"
                document={moved as ProjectDocumentSummary}
                target={{ key: 'acme.OPS', kind: 'project', name: 'Ops' } as never}
                placement={{ parentId, previousSiblingId: null, nextSiblingId: null, position: 0 }}
                onClose={() => {}}
              />
            </AppRouterContext.Provider>
          </PathParamsContext.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await settle();
}

const page = { id: 1, parentId: null, title: 'Plan', isPrivate: true, ownerUserId: 'u1' };
const board = { id: 2, parentId: null, title: 'Board', isPrivate: true };

describe('DocumentMoveSpaceDialog', () => {
  it('says a page moved under a private parent takes its access', async () => {
    serve({ '/projects/acme.MKT/documents': [page], '/projects/acme.OPS/documents': [board] });

    await showDialog(page, 2);

    assert.match(document.body.textContent!, /It takes the access of Board/);
    assert.doesNotMatch(document.body.textContent!, /It stays private/);
  });

  it('says a public page moved under a private parent takes its access', async () => {
    const open = { ...page, isPrivate: false };
    serve({ '/projects/acme.MKT/documents': [open], '/projects/acme.OPS/documents': [board] });

    await showDialog(open, 2);

    assert.match(document.body.textContent!, /It takes the access of Board/);
  });

  it('says a private page moved to the top level stays private', async () => {
    serve({ '/projects/acme.MKT/documents': [page], '/projects/acme.OPS/documents': [board] });

    await showDialog(page, null);

    assert.match(document.body.textContent!, /It stays private/);
    assert.doesNotMatch(document.body.textContent!, /It takes the access/);
  });
});
