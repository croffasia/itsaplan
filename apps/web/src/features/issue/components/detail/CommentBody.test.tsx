import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLImageElement',
  'HTMLAnchorElement',
  'Node',
  'Element',
  'SVGElement',
  'NodeFilter',
  'Event',
  'MouseEvent',
  'PointerEvent',
  'CustomEvent',
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const shot = {
  id: 'f-1',
  filename: 'shot.png',
  contentType: 'image/png',
  sizeBytes: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  url: '/media/attachments/f-1/raw',
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperties(globalThis, {
    fetch: { configurable: true, value: async () => Response.json(null) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { qk } = await import('@/services/queryKeys');
  client.setQueryData(qk.attachments(1), [shot]);
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  // Better Auth's stores dispose their browser listeners one second after unmount.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function show(canEdit: boolean) {
  const { default: CommentBody } = await import('./CommentBody');
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
            <CommentBody
              issueId={1}
              body={`What I see:\n\n![shot.png](${shot.url})`}
              internal={false}
              canEditImages={canEdit}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    );
  });
}

async function clickImage() {
  const image = document.querySelector<HTMLImageElement>(`img[src="${shot.url}"]`)!;
  await act(async () => image.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

const editButton = () => document.querySelector('[role="dialog"] button[aria-label="Edit"]');
const imageEditButton = () => document.querySelector('.node-image button[aria-label="Edit"]');

describe('CommentBody', () => {
  it("opens an image of the issue's files in the viewer, with editing for the author", async () => {
    await show(true);
    assert.ok(imageEditButton());
    await clickImage();

    assert.ok(document.querySelector('[role="dialog"]')?.textContent?.includes('shot.png'));
    assert.ok(editButton());
  });

  it('opens the viewer without editing for a reader who may not edit the comment', async () => {
    await show(false);
    assert.equal(imageEditButton(), null);
    await clickImage();

    assert.ok(document.querySelector('[role="dialog"]'));
    assert.equal(editButton(), null);
  });
});
