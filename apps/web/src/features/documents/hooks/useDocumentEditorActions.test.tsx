import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import documents from '../../../../messages/en/documents.json';
import common from '../../../../messages/en/common.json';
import { toast } from 'sonner';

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
    if (name === 'window' || name === 'IS_REACT_ACT_ENVIRONMENT') continue;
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

describe('useDocumentEditorActions', () => {
  it('says why an action did nothing on a draft in conflict, in error or out of sync', async () => {
    const errors: unknown[] = [];
    const error = toast.error;
    toast.error = ((message: unknown) => errors.push(message)) as typeof toast.error;
    const { useDocumentEditorActions } = await import('./useDocumentEditorActions');
    let lock: () => void = () => {};
    function Probe({
      saveState,
      status = 'error',
    }: {
      saveState: 'conflict' | 'error' | 'saved';
      status?: 'connecting' | 'error';
    }) {
      const actions = useDocumentEditorActions({
        spaceKey: 'acme.MKT',
        document: { id: 1 } as ProjectDocument,
        gate: { pending: false, run: (action) => action() },
        draft: { saveState } as never,
        collaboration: { status, flush: async () => null } as never,
        usesSession: true,
        onDuplicate: async () => {},
      });
      lock = () => actions.setLocked(true);
      return null;
    }

    try {
      await render(<Probe saveState="conflict" />);
      await act(async () => lock());
      await render(<Probe saveState="error" />);
      await act(async () => lock());
      await render(<Probe saveState="saved" />);
      await act(async () => lock());
      await render(<Probe saveState="saved" status="connecting" />);
      await act(async () => lock());
    } finally {
      toast.error = error;
    }

    assert.deepEqual(errors, [
      documents.conflict,
      documents.saveFailed,
      documents.sync.error,
      documents.sync.connecting,
    ]);
  });
});
