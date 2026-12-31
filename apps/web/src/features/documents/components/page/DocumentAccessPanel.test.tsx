import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import documents from '../../../../../messages/en/documents.json';

const keys = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'KeyboardEvent',
  'HTMLButtonElement',
  'HTMLFormElement',
  'ResizeObserver',
  'Node',
  'Element',
  'NodeFilter',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'Event',
  'CustomEvent',
  'SVGElement',
  'DocumentFragment',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
const originalFetch = globalThis.fetch;

beforeEach(async () => {
  originals = new Map(
    keys.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  for (const name of keys) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: name === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[name],
    });
  }
  Object.defineProperty(window, '__ITSAPLAN_ENV__', { value: { apiUrl: 'https://api.test' } });
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.teams, []);
  client.setQueryData(qk.documents('project'), []);
  client.setQueryData(qk.documentAccessCandidates('project'), []);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const badge = () => document.querySelector('section h3 span')?.textContent;
const picker = () =>
  document.querySelector(`input[placeholder="${documents.access.searchPeople}"]`);

function buttonFor(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  assert.ok(button, label);
  return button;
}

// React Query schedules the pending-state notification on the next tick.
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

async function click(target: string | HTMLButtonElement) {
  const button = typeof target === 'string' ? buttonFor(target) : target;
  await act(async () => button.click());
  await flush();
}

async function deny(request: PromiseWithResolvers<Response>) {
  await act(async () => request.resolve(Response.json({ error: 'Forbidden' }, { status: 403 })));
  await flush();
}

it('turns off a direct link before opening the people picker', async () => {
  const page = {
    id: 17,
    parentId: null,
    visibility: 'public',
    memberIds: [] as string[],
    shareToken: 'test',
    shareExpiresAt: null,
    shareIncludeIssues: false,
    shareIncludeChildren: false,
  } as ProjectDocument;
  client.setQueryData(qk.document('project', page.id), page);
  const writes: string[] = [];
  const toggle = Promise.withResolvers<Response>();
  const confirmation = Promise.withResolvers<Response>();
  let revoked = false;
  globalThis.fetch = (async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/get-session')) return Response.json(null);
    if (path === '/documents/17' && !init?.method)
      return Response.json(revoked ? { ...page, shareToken: null } : page);
    writes.push(`${init?.method} ${path}`);
    if (writes.length === 1) return toggle.promise;
    if (writes.length === 2) return confirmation.promise;
    revoked = true;
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const { default: DocumentAccessPanel } = await import('./DocumentAccessPanel');
  const { useDocumentQuery } = await import('../../services/documents.service');
  function Panel() {
    const { data } = useDocumentQuery('project', page.id);
    assert.ok(data);
    return (
      <DocumentAccessPanel
        spaceKey="project"
        document={data}
        ancestors={[]}
        hasSubpages={false}
        canChange
        canShare
        sharingEnabled
        disabled={false}
        onClose={() => {}}
        onChange={() => assert.fail('Visibility changed before choosing a person')}
      />
    );
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, documents }}>
          <Panel />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  assert.equal(badge(), documents.publicLink.on);
  await click(documents.access.specificPeople);
  assert.equal(badge(), documents.publicLink.on);
  await click(common.cancel);
  assert.deepEqual(writes, []);
  assert.equal(picker(), null);

  const remove = 'DELETE /documents/17/share';
  const shareSwitch = document.querySelector<HTMLButtonElement>('[role="switch"]');
  assert.ok(shareSwitch);
  await click(shareSwitch);
  assert.deepEqual(writes, [remove]);
  assert.ok(buttonFor(documents.access.specificPeople).disabled);
  await deny(toggle);
  assert.equal(badge(), documents.publicLink.on);

  await click(documents.access.specificPeople);
  await click(documents.access.turnOffLink);
  assert.deepEqual(writes, [remove, remove]);
  assert.ok(buttonFor(common.cancel).disabled);
  assert.ok(buttonFor(documents.access.turnOffLink).disabled);
  assert.ok(buttonFor(documents.access.specificPeople).disabled);
  assert.equal(badge(), documents.publicLink.on);
  assert.equal(picker(), null);
  await deny(confirmation);
  assert.equal(badge(), documents.publicLink.on);
  assert.equal(picker(), null);
  await click(documents.access.turnOffLink);
  assert.deepEqual(writes, [remove, remove, remove]);
  assert.ok(picker());
  assert.equal(badge(), documents.publicLink.off);
});
