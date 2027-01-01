import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { toast, type ToastT } from 'sonner';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import type { ProjectDocumentRevision } from '@/lib/api/endpoints/documents';
import common from '../../../../../messages/en/common.json';
import documents from '../../../../../messages/en/documents.json';

// Radix picks its layout effect when it is first loaded, and its portals only mount with the real
// one. So the dialog is imported once a DOM exists: in the first test's setup, not at the top.
type Dialog = typeof import('./DocumentHistoryDialog');

const replaced = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
];

type Spy = { mockImplementation: (impl: () => unknown) => Spy; mockRestore: () => void };
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => Spy;
};

const conflict = 'This document changed elsewhere. Reload it before continuing.';

const revision = (id: number): ProjectDocumentRevision => ({
  id,
  documentId: 42,
  version: id,
  title: 'Runbook',
  createdByUserId: null,
  createdAt: '2026-09-01T00:00:00.000Z',
  parentId: null,
  content: `Version ${id}`,
  contentJson: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: `Version ${id}` }] }],
  },
  icon: null,
  cover: null,
  coverPosition: 50,
  metadata: {},
  fullWidth: false,
  isPrivate: false,
  isLocked: false,
  archivedAt: null,
  position: 0,
});

describe('DocumentHistoryDialog restore failure', () => {
  let dom: JSDOM;
  let root: Root;
  let client: QueryClient;
  let descriptors: Map<string, PropertyDescriptor | undefined>;
  let session: Spy;
  let posts: string[];

  const errorToasts = () =>
    toast
      .getToasts()
      .filter((one): one is ToastT => !('dismiss' in one) && one.type === 'error')
      .map((one) => one.title);

  async function api(input: RequestInfo | URL, init?: RequestInit) {
    const path = new URL(String(input)).pathname;
    if (init?.method === 'POST') {
      posts.push(path);
      return Response.json({ error: conflict }, { status: 409 });
    }
    if (path === '/documents/42/revisions') return Response.json([revision(2), revision(1)]);
    if (path === '/documents/42/revisions/1') return Response.json(revision(1));
    return Response.json([]);
  }

  beforeEach(async () => {
    descriptors = new Map(
      replaced.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
    Object.defineProperty(dom.window, 'matchMedia', {
      value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    });
    dom.window.Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
    const own: Record<string, unknown> = {
      getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
      requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
      cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
      ResizeObserver: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
      fetch: api,
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const name of replaced) {
      const value = own[name] ?? dom.window[name as keyof typeof dom.window];
      Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    }
    window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
    posts = [];
    toast.dismiss();

    client = new QueryClient({
      // The rule of the app's MutationCache (components/providers.tsx).
      mutationCache: new MutationCache({
        onError: (error, _vars, _ctx, mutation) => {
          if (!mutation.meta?.suppressErrorToast) toast.error(error.message);
        },
      }),
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
        mutations: { retry: false },
      },
    });
    const auth = await import('@/lib/auth-client');
    session = spyOn(auth, 'useSession').mockImplementation(() => ({
      data: null,
      isPending: false,
      error: null,
    }));
    const { createRoot } = await import('react-dom/client');
    const { default: DocumentHistoryDialog } = await import('./DocumentHistoryDialog');
    root = createRoot(document.getElementById('root')!);
    await act(async () =>
      root.render(
        <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, documents }}>
              <RelativeTimeProvider>
                <DocumentHistoryDialog
                  open
                  spaceKey="eng"
                  documentId={42}
                  title="Runbook"
                  version={2}
                  initialRevisionId={1}
                  authorNames={{}}
                  canRestore
                  onOpenChange={() => undefined}
                  onRestored={() => undefined}
                />
              </RelativeTimeProvider>
            </NextIntlClientProvider>
          </QueryClientProvider>
        </AppRouterContext.Provider>,
      ),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    // The read-only editor of the preview finishes tearing down after unmount.
    await new Promise((resolve) => setTimeout(resolve, 20));
    session.mockRestore();
    toast.dismiss();
    client.clear();
    dom.window.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  async function until(check: () => boolean) {
    for (let i = 0; i < 100 && !check(); i++) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    assert.ok(check(), 'the condition never held');
  }

  it('shows the reason for a refused restore beside the version, without a toast', async () => {
    const restoreButton = () =>
      [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (one) => one.textContent === documents.restoreVersion,
      );
    const alert = () => document.querySelector('[role="alert"]');
    await until(() => restoreButton() !== undefined);
    await act(async () => restoreButton()!.click());
    await until(() => alert() !== null);

    assert.deepEqual(posts, ['/documents/42/revisions/1/restore']);
    assert.equal(alert()?.textContent, conflict);
    assert.deepEqual(errorToasts(), []);
  });
});

describe('DocumentHistoryDialog restore guard', () => {
  let canApplyDocumentHistoryRestore: Dialog['canApplyDocumentHistoryRestore'];
  let canInteractWithDocumentHistory: Dialog['canInteractWithDocumentHistory'];

  before(async () => {
    const dialog = await import('./DocumentHistoryDialog');
    canApplyDocumentHistoryRestore = dialog.canApplyDocumentHistoryRestore;
    canInteractWithDocumentHistory = dialog.canInteractWithDocumentHistory;
  });

  it('allows interaction only when no restore owns the dialog', () => {
    assert.equal(canInteractWithDocumentHistory(null), true);
    assert.equal(canInteractWithDocumentHistory(0), false);
    assert.equal(canInteractWithDocumentHistory(42), false);
  });

  it('accepts the active restore while the dialog is mounted and open', () => {
    assert.equal(
      canApplyDocumentHistoryRestore({
        attempt: 2,
        currentAttempt: 2,
        open: true,
        mounted: true,
      }),
      true,
    );
  });

  it('rejects restore results after the dialog closes', () => {
    assert.equal(
      canApplyDocumentHistoryRestore({
        attempt: 2,
        currentAttempt: 2,
        open: false,
        mounted: true,
      }),
      false,
    );
  });

  it('rejects an older result after a new attempt starts', () => {
    assert.equal(
      canApplyDocumentHistoryRestore({
        attempt: 2,
        currentAttempt: 3,
        open: true,
        mounted: true,
      }),
      false,
    );
  });

  it('rejects restore results after unmount', () => {
    assert.equal(
      canApplyDocumentHistoryRestore({
        attempt: 2,
        currentAttempt: 2,
        open: true,
        mounted: false,
      }),
      false,
    );
  });
});
