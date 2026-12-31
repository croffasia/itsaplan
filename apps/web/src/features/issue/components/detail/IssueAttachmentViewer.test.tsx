import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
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
  'HTMLMediaElement',
  'Node',
  'Element',
  'SVGElement',
  'NodeFilter',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'PointerEvent',
  'CustomEvent',
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const file = (id: string, filename: string, contentType: string) => ({
  id,
  filename,
  contentType,
  sizeBytes: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  url: `/media/attachments/${id}/raw`,
});

const a = file('f-a', 'a.png', 'image/png');
const archive = file('f-zip', 'logs.zip', 'application/zip');
const b = file('f-b', 'b.png', 'image/png');
const c = file('f-c', 'c.png', 'image/png');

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
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function open(files: ReturnType<typeof file>[], attachment: ReturnType<typeof file>) {
  const { qk } = await import('@/services/queryKeys');
  client.setQueryData(qk.attachments(1), files);
  client.setQueryData(qk.onlyOfficeOrigins, { origins: [] });
  const { default: IssueAttachmentViewer } = await import('./IssueAttachmentViewer');
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
          <IssueAttachmentViewer
            issueId={1}
            attachment={attachment}
            editable={false}
            onClose={() => {}}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
}

const shown = () => document.querySelector('[role="dialog"] img')?.getAttribute('alt');
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[role="dialog"] button[aria-label="${label}"]`);

async function click(label: string) {
  await act(async () => button(label)!.click());
}

async function press(key: string) {
  await act(async () =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
  );
}

describe('IssueAttachmentViewer', () => {
  it('steps through the files with a preview and wraps around at both ends', async () => {
    await open([a, archive, b, c], b);
    assert.equal(shown(), 'b.png');

    await click('Next');
    assert.equal(shown(), 'c.png');
    await click('Next');
    assert.equal(shown(), 'a.png');
    await click('Previous');
    assert.equal(shown(), 'c.png');
  });

  it('steps with the left and right arrow keys', async () => {
    await open([a, b, c], a);

    await press('ArrowLeft');
    assert.equal(shown(), 'c.png');
    await press('ArrowRight');
    assert.equal(shown(), 'a.png');
  });

  it('shows no arrows when the issue has one file with a preview', async () => {
    await open([archive, a], a);

    assert.equal(shown(), 'a.png');
    assert.equal(button('Next'), null);
    assert.equal(button('Previous'), null);
  });
});
