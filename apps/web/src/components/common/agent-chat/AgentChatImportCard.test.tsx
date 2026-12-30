import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { IssueImport } from '@/lib/api/endpoints/imports';
import common from '../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    navigator: { configurable: true, value: { userAgent: '' } },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  originalFetch = globalThis.fetch;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function draft(status: IssueImport['status']): IssueImport {
  return {
    id: 'import-1',
    filename: 'tasks.csv',
    contentType: 'text/csv',
    sizeBytes: 12,
    status,
    mapping: { title: 'Task' },
    errorText: null,
    createdAt: '2026-12-30T00:00:00.000Z',
  };
}

async function renderCard(served: IssueImport) {
  globalThis.fetch = (async () => Response.json(served)) as unknown as typeof fetch;
  const { default: AgentChatImportCard } = await import('./AgentChatImportCard');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
        <AgentChatImportCard importId={served.id} />
      </NextIntlClientProvider>,
    ),
  );
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
}

const { importDone, importCanceled } = common.agentChat;
const text = () => document.body.textContent!;

describe('AgentChatImportCard', () => {
  // The card is read again whenever the chat is opened, long after Confirm was pressed.
  it('says a confirmed import was confirmed when the chat is opened again', async () => {
    await renderCard(draft('confirmed'));
    assert.ok(text().includes(importDone));
    assert.equal(document.querySelectorAll('button').length, 0);
  });

  it('keeps the canceled text for a canceled import', async () => {
    await renderCard(draft('canceled'));
    assert.ok(text().includes(importCanceled));
    assert.ok(!text().includes(importDone));
  });
});
