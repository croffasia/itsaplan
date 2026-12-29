import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { SyncProvider } from '@/context/syncContext';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';
import InternalComments from './InternalComments';

const scope = { issueId: 8, projectId: 4, userId: 'alice' };
const note = {
  id: 7,
  authorId: 'alice',
  authorName: 'Alice',
  body: 'Private note',
  createdAt: '2026-06-10T10:00:00Z',
  updatedAt: null,
};
const path = '/issues/8/internal-comments?projectId=4';
let root: Root;
let client: QueryClient;
let dom: JSDOM;
let originals: Map<string, PropertyDescriptor | undefined>;
let revision: string;
function page(items: unknown[]) {
  return Response.json({ items, rev: revision });
}
let respond: (path: string, init: RequestInit) => Promise<Response>;

beforeEach(async () => {
  revision = '0';
  dom = new JSDOM('<div id="root"></div>', { url: 'https://web.test' });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver,
    CustomEvent: dom.window.CustomEvent,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: (url: string, init: RequestInit) => {
      const { pathname, search } = new URL(url);
      if (pathname === '/sync/rev') {
        const scopes = new URL(url).searchParams.get('scopes')!.split(',');
        return Response.json({
          revs: Object.fromEntries(
            scopes.map((key) => [key, key.startsWith('internalComments:') ? revision : '1']),
          ),
        });
      }
      return respond(pathname + search, init);
    },
  };
  originals = new Map(
    Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  for (const [name, value] of Object.entries(globals))
    Object.defineProperty(globalThis, name, { configurable: true, value });
  client = new QueryClient();
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function render(canWrite: boolean, target = scope) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <SyncProvider>
          <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, issue }}>
            <RelativeTimeProvider>
              <TooltipProvider>
                <InternalComments key={JSON.stringify(target)} scope={target} canWrite={canWrite} />
              </TooltipProvider>
            </RelativeTimeProvider>
          </NextIntlClientProvider>
        </SyncProvider>
      </QueryClientProvider>,
    ),
  );
}

async function click(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  assert.ok(button, label);
  await act(async () => button.click());
}

async function waitFor(predicate: () => boolean) {
  for (let n = 0; n < 80 && !predicate(); n++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  assert.ok(predicate(), document.body.textContent ?? '');
}

const editor = () => document.querySelector('textarea');
async function type(body: string) {
  const input = editor()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
      input,
      body,
    );
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

it('reads private notes only when expanded and hides cached notes on access loss', async () => {
  const requests: string[] = [];
  respond = async (url) => {
    requests.push(url);
    return page([note]);
  };
  await render(false);
  assert.deepEqual(requests, []);
  await click(issue.internalComments.title);
  await waitFor(() => document.body.textContent!.includes(note.body));
  assert.deepEqual(requests, [path]);
  assert.equal(editor(), null);
  assert.equal(document.querySelector('article button'), null);
  respond = async () => Response.json({ error: 'Forbidden' }, { status: 403 });
  await act(async () => client.invalidateQueries());
  await waitFor(() => !!document.querySelector('[role="alert"]'));
  assert.ok(!document.body.textContent!.includes(note.body));
});

it('keeps plain text private across project and account changes', async () => {
  respond = async () =>
    page([note, { ...note, id: 8, authorId: 'ben', body: '<img src="remote">' }]);
  await render(true);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  assert.equal(document.querySelectorAll('article').length, 2);
  assert.equal(document.querySelectorAll('article button').length, 2);
  assert.equal(document.querySelector('img'), null);
  assert.ok(document.body.textContent!.includes('<img src="remote">'));
  respond = async () => page([]);
  await type('draft');
  await render(true, { ...scope, userId: 'ben' });
  assert.ok(!document.body.textContent!.includes(note.body));
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  assert.equal(editor()?.value, '');
  await render(true, { ...scope, projectId: 5 });
  assert.ok(!document.body.textContent!.includes(note.body));
});

it('posts only to the internal endpoint and retains edits made during the request', async () => {
  let finish!: () => void;
  const writes: unknown[] = [];
  respond = async (url, init) => {
    if (init.method === 'POST') {
      writes.push([url, JSON.parse(String(init.body))]);
      return new Promise((resolve) => {
        finish = () => resolve(Response.json(note));
      });
    }
    return page([]);
  };
  await render(true);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  let sharedPaste = false;
  document.addEventListener('paste', () => {
    sharedPaste = true;
  });
  editor()!.dispatchEvent(new dom.window.Event('paste', { bubbles: true }));
  document
    .querySelector('section button')!
    .dispatchEvent(new dom.window.Event('paste', { bubbles: true }));
  assert.equal(sharedPaste, false);
  await type('Review');
  await click(issue.internalComments.post);
  await type('Next');
  await click(issue.internalComments.title);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  assert.ok(document.querySelector<HTMLButtonElement>('textarea + div button')?.disabled);
  await act(async () => finish());
  await waitFor(() => client.isMutating() === 0);
  assert.equal(editor()?.value, 'Next');
  assert.deepEqual(writes, [[path, { body: 'Review' }]]);
});

it('refetches from a zero baseline if the first poll sees a newer internal comment', async () => {
  let first = true;
  respond = async () => {
    if (!first) return page([note]);
    first = false;
    const empty = page([]);
    revision = '1';
    return empty;
  };
  await render(false);
  await click(issue.internalComments.title);
  await waitFor(() => document.body.textContent!.includes(note.body));
});

it('retains an unsent draft in memory when collapsed and after a failed read', async () => {
  respond = async () => page([]);
  await render(true);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  await type('Unsent');
  await click(issue.internalComments.title);
  assert.equal(editor(), null);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  assert.equal(editor()?.value, 'Unsent');
  respond = async () => Response.json({ error: 'Unavailable' }, { status: 503 });
  await act(async () => client.invalidateQueries({ queryKey: ['internalComments'] }));
  await waitFor(() => !!document.querySelector('[role="alert"]'));
  respond = async () => page([]);
  await click(common.loadFailed.retry);
  await waitFor(() => !!editor());
  assert.equal(editor()?.value, 'Unsent');
});

it('retains a private edit independently of a new note and sends the project with the edit', async () => {
  const writes: unknown[] = [];
  let current = note;
  respond = async (url, init) => {
    if (init.method === 'PATCH') {
      const body = JSON.parse(String(init.body)).body;
      writes.push([url, body]);
      current = { ...note, body };
      return Response.json(current);
    }
    return page([current]);
  };
  await render(true);
  await click(issue.internalComments.title);
  await waitFor(() => !!editor());
  await type('New');
  await act(async () => document.querySelector<HTMLButtonElement>('article button')!.click());
  const edit = () => document.querySelector('article textarea') as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
      edit(),
      'Edited',
    );
    edit().dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await click(issue.internalComments.title);
  await click(issue.internalComments.title);
  await waitFor(() => !!edit());
  assert.equal(edit().value, 'Edited');
  await click(common.save);
  await waitFor(() => !edit() && document.body.textContent!.includes('Edited'));
  assert.deepEqual(writes, [['/issues/8/internal-comments/7?projectId=4', 'Edited']]);
  assert.equal(editor()?.value, 'New');
});
