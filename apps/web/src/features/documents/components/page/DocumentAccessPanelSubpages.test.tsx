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

// Answers each API path from `routes`, and 404 for any other. A route may hold a promise.
// Returns the requests sent, as "METHOD /path".
function serve(routes: Record<string, unknown>) {
  const requests: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://api.test');
    requests.push(`${init?.method ?? 'GET'} ${url.pathname}`);
    const body = await routes[url.pathname];
    return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200 });
  }) as typeof fetch;
  return requests;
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
  parentId: null,
  visibility: 'public',
  memberIds: [],
  shareToken: null,
  accessFromParent: false,
} as unknown as ProjectDocument;

const pages = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
];

async function renderPanel(target: ProjectDocument) {
  const { default: DocumentAccessPanel } = await import('./DocumentAccessPanel');
  const changes: boolean[] = [];
  await render(
    <DocumentAccessPanel
      spaceKey="acme.MKT"
      document={target}
      ancestors={[]}
      hasSubpages
      canChange
      canShare={false}
      sharingEnabled
      disabled={false}
      onClose={() => {}}
      onChange={(isPrivate) => changes.push(isPrivate)}
    />,
  );
  return changes;
}

function radio(label: string) {
  return [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((option) =>
    option.textContent!.includes(label),
  )!;
}

describe('DocumentAccessPanel', () => {
  it('warns before closing a page whose subpage has a public link', async () => {
    serve({
      '/projects/acme.MKT/shares': { documents: [{ id: 2 }] },
      '/projects/acme.MKT/documents': pages,
    });
    const changes = await renderPanel(page);

    await act(async () => radio(documents.access.onlyYou).click());

    assert.deepEqual(changes, []);
    assert.match(document.body.textContent!, /This turns off the public links of subpages\./);
  });

  it('names both links when the page and a subpage are shared', async () => {
    serve({
      '/projects/acme.MKT/shares': { documents: [{ id: 1 }, { id: 2 }] },
      '/projects/acme.MKT/documents': pages,
    });
    const changes = await renderPanel({ ...page, shareToken: 'token' });

    await act(async () => radio(documents.access.onlyYou).click());

    assert.deepEqual(changes, []);
    const text = document.body.textContent!;
    assert.match(
      text,
      /This turns off the public link\. This turns off the public links of subpages\./,
    );
    const buttons = [...document.querySelectorAll('button')].map((button) => button.textContent);
    assert.ok(buttons.includes(documents.access.turnOffLinks));
  });

  it('keeps the options disabled until the links are read', async () => {
    let answer!: (body: unknown) => void;
    serve({
      '/projects/acme.MKT/shares': new Promise((done) => (answer = done)),
      '/projects/acme.MKT/documents': pages,
    });
    await renderPanel(page);

    assert.equal(radio(documents.access.onlyYou).disabled, true);

    answer({ documents: [{ id: 2 }] });
    await settle();
    assert.equal(radio(documents.access.onlyYou).disabled, false);
  });

  it('keeps the options disabled until the pages are read', async () => {
    let answer!: (body: unknown) => void;
    serve({
      '/projects/acme.MKT/shares': { documents: [{ id: 2 }] },
      '/projects/acme.MKT/documents': new Promise((done) => (answer = done)),
    });
    await renderPanel(page);

    assert.equal(radio(documents.access.onlyYou).disabled, true);

    answer(pages);
    await settle();
    assert.equal(radio(documents.access.onlyYou).disabled, false);
  });

  it('turns off the links of subpages before opening the people picker', async () => {
    const requests = serve({
      '/projects/acme.MKT/shares': { documents: [{ id: 2 }] },
      '/projects/acme.MKT/documents': pages,
      '/documents/2/share': {},
    });
    const changes = await renderPanel(page);

    await act(async () => radio(documents.access.specificPeople).click());
    const turnOff = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === documents.access.turnOffLinks,
    )!;
    await act(async () => turnOff.click());
    await settle();

    assert.ok(requests.includes('DELETE /documents/2/share'));
    assert.deepEqual(changes, []);
  });
});
