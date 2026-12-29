import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { MemberCandidate } from '@/lib/api/endpoints/members';
import common from '../../../../../messages/en/common.json';
import members from '../../../../../messages/en/members.json';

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
  'HTMLInputElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
];

const candidates: MemberCandidate[] = ['ann', 'bob', 'eve', 'bot'].map((name) => ({
  userId: name,
  name,
  email: `${name}@example.com`,
  username: name,
  image: null,
  isAgent: name === 'bot',
}));

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let posts: { path: string; body: unknown }[];
let refused: string[];
let closed: number;

async function api(input: RequestInfo | URL, init?: RequestInit) {
  const path = new URL(String(input)).pathname;
  if (init?.method === 'POST') {
    const body = JSON.parse(String(init.body));
    posts.push({ path, body });
    if (refused.includes(body.userId ?? body.email)) {
      return Response.json({ error: 'Taken', code: 'ALREADY_PROJECT_MEMBER' }, { status: 409 });
    }
    if (path.endsWith('/invites')) return Response.json({ emailQueued: true }, { status: 201 });
    return new Response(null, { status: 204 });
  }
  if (path.endsWith('/candidates')) return Response.json(candidates);
  if (path.endsWith('/invites')) return Response.json([]);
  return Response.json([{ id: 7, name: 'Member', isDefault: true }]);
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

async function click(selector: string, text: string) {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
    (element.getAttribute('aria-label') ?? element.textContent)?.includes(text),
  );
  assert.ok(found, text);
  await act(async () => found.click());
  await settle();
}

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  const { set } = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!;
  await act(async () => {
    set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}

async function press(selector: string, text: string, key: string) {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
    element.textContent?.includes(text),
  );
  assert.ok(found, text);
  await act(async () => found.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
  await settle();
}

const rows = () => [...document.querySelectorAll('li')].map((row) => row.textContent);

beforeEach(async () => {
  descriptors = new Map(
    replaced.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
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
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  posts = [];
  refused = [];
  closed = 0;

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  const { default: MemberAddDialog } = await import('./MemberAddDialog');
  root = createRoot(document.getElementById('root')!);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, members }}>
          <MemberAddDialog
            projectKey="eng.RUN"
            teamId={5}
            teamName="Engineering"
            canAdd
            canInvite
            canGrantOwner
            canReadInvites
            onClose={() => closed++}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
  await click('[role="combobox"]', 'Select people');
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('adds the picked members and invites the typed address with one submit', async () => {
  await click('[cmdk-item]', 'ann');
  await click('[cmdk-item]', 'bob');
  await click('[cmdk-item]', 'eve');
  await click('[cmdk-item]', 'eve');
  await type('new@example.com');
  await click('[cmdk-item]', 'Invite new@example.com');
  assert.equal(document.querySelector('[cmdk-item]'), null);
  await click('button', 'Add to project');

  const role = { role: 'member', roleId: 7 };
  assert.deepEqual(posts, [
    { path: '/projects/eng.RUN/members', body: { userId: 'ann', ...role } },
    { path: '/projects/eng.RUN/members', body: { userId: 'bob', ...role } },
    { path: '/projects/eng.RUN/invites', body: { email: 'new@example.com', ...role } },
  ]);
  assert.equal(closed, 1);
});

it('keeps only the refused person, says why, and sends only them again', async () => {
  refused = ['bob'];
  await click('[cmdk-item]', 'ann');
  await click('[cmdk-item]', 'bob');
  await click('button', 'Add to project');

  assert.equal(closed, 0);
  assert.equal(rows().length, 1);
  assert.match(rows()[0]!, /bob@example\.com is already in this project/);

  posts = [];
  refused = [];
  await click('button', 'Add to project');
  assert.deepEqual(
    posts.map((post) => post.body),
    [{ userId: 'bob', role: 'member', roleId: 7 }],
  );
  assert.equal(closed, 1);
});

it('drops an old refusal when the role changes', async () => {
  refused = ['bob'];
  await click('[cmdk-item]', 'bob');
  await click('button', 'Add to project');
  assert.match(rows()[0]!, /already in this project/);

  await press('[role="combobox"]', 'Member', 'ArrowDown');
  await press('[role="option"]', 'Owner', 'Enter');
  assert.doesNotMatch(rows()[0]!, /already in this project/);
});

it('does not offer an agent while Owner is the role', async () => {
  const agent = () =>
    [...document.querySelectorAll('[cmdk-item]')].find((item) => item.textContent?.includes('bot'));
  assert.equal(agent()!.getAttribute('aria-disabled'), 'false');

  await press('[role="combobox"]', 'Member', 'ArrowDown');
  await press('[role="option"]', 'Owner', 'Enter');
  await click('[role="combobox"]', 'Select people');
  assert.equal(agent()!.getAttribute('aria-disabled'), 'true');
  assert.match(agent()!.textContent!, /An AI agent can't be an owner/);

  await click('[cmdk-item]', 'bot');
  assert.deepEqual(rows(), []);
});

it('keeps the focus in the search when a member is pressed', async () => {
  const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  await act(async () => document.querySelector('[cmdk-item]')!.dispatchEvent(press));
  assert.equal(press.defaultPrevented, true);
});
