import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import documents from '../../../../../messages/en/documents.json';
import common from '../../../../../messages/en/common.json';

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
  'HTMLFormElement',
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

async function render(node: ReactNode) {
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ documents, common }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await settle();
}

const page = {
  id: 1,
  hasSubpages: true,
  shareIncludeChildren: false,
  shareExpiresAt: null,
} as ProjectDocument;

describe('DocumentPublicLinkSettings', () => {
  it('does not promise subpages when every subpage is private', async () => {
    serve({ '/projects/acme.MKT/documents': [{ id: 2, parentId: 1, isPrivate: true }] });
    const { default: DocumentPublicLinkSettings } = await import('./DocumentPublicLinkSettings');

    await render(
      <DocumentPublicLinkSettings
        spaceKey="acme.MKT"
        document={page}
        token="t"
        busy={false}
        onChange={async () => ({}) as never}
      />,
    );

    assert.match(document.body.textContent!, /No subpage opens/);
    assert.doesNotMatch(document.body.textContent!, /Pages below this one open too/);
  });
});
