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

function draft(rights: Pick<IssueImport, 'canConfirm' | 'canCancel'>): IssueImport {
  return {
    id: 'import-1',
    filename: 'tasks.csv',
    contentType: 'text/csv',
    sizeBytes: 12,
    status: 'mapped',
    mapping: { title: 'Task' },
    errorText: null,
    createdAt: '2026-12-30T00:00:00.000Z',
    ...rights,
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

const { confirmImport: CONFIRM, cancelImport: CANCEL, importNoAccess } = common.agentChat;
const labels = () => Array.from(document.querySelectorAll('button'), (b) => b.textContent);

describe('AgentChatImportCard', () => {
  it('offers Confirm and Cancel to someone who may use them', async () => {
    await renderCard(draft({ canConfirm: true, canCancel: true }));
    assert.deepEqual(labels(), [CONFIRM, CANCEL]);
    assert.ok(!document.body.textContent!.includes(importNoAccess));
  });

  it('tells a reader who may confirm instead of showing buttons that answer 403', async () => {
    await renderCard(draft({ canConfirm: false, canCancel: false }));
    assert.deepEqual(labels(), []);
    assert.ok(document.body.textContent!.includes(importNoAccess));
  });

  it('shows only the button the person may use', async () => {
    await renderCard(draft({ canConfirm: true, canCancel: false }));
    assert.deepEqual(labels(), [CONFIRM]);
  });
});
