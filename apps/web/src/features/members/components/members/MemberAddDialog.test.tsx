import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { toast, type ToastT } from 'sonner';
import type { MemberCandidate } from '@/lib/api/endpoints/members';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { LOCALES } from '@/i18n/locales';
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

const memberMatrix = { work_items: { create: true, edit: true, read: true, delete: false } };
const adminMatrix = {
  ...memberMatrix,
  members_manage: { create: true, edit: true, read: true, delete: true },
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let posts: { path: string; body: unknown }[];
let refused: string[];
let refusedCodes: Record<string, string>;
let closed: number;
let holdPosts: Promise<void> | null;

async function api(input: RequestInfo | URL, init?: RequestInit) {
  const path = new URL(String(input)).pathname;
  if (init?.method === 'POST') {
    if (holdPosts) await holdPosts;
    const body = JSON.parse(String(init.body));
    posts.push({ path, body });
    const target = body.userId ?? body.email;
    const code =
      refusedCodes[target] ?? (refused.includes(target) ? 'ALREADY_PROJECT_MEMBER' : null);
    if (code) {
      return Response.json({ error: 'Taken', code }, { status: 409 });
    }
    if (path.endsWith('/invites')) return Response.json({ emailQueued: true }, { status: 201 });
    return new Response(null, { status: 204 });
  }
  if (path.endsWith('/candidates')) return Response.json(candidates);
  if (path.endsWith('/invites')) return Response.json([]);
  return Response.json([
    { id: 7, name: 'Member', isDefault: true, permissions: memberMatrix },
    { id: 9, name: 'Lead', isDefault: false, permissions: adminMatrix },
  ]);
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

const activeToasts = () =>
  toast
    .getToasts()
    .filter((one): one is ToastT => !('dismiss' in one))
    .map((one) => ({ type: one.type, title: one.title, description: one.description }));

let MemberAddDialog: typeof import('./MemberAddDialog').default;

async function render(grantLimit: Permissions | null) {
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
            canGrantOwner={grantLimit === null}
            grantLimit={grantLimit}
            canReadInvites
            onClose={() => closed++}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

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
  refusedCodes = {};
  closed = 0;
  holdPosts = null;
  toast.dismiss();

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  ({ default: MemberAddDialog } = await import('./MemberAddDialog'));
  root = createRoot(document.getElementById('root')!);
  await render(null);
  await click('[role="combobox"]', 'Select people');
});

afterEach(async () => {
  await act(async () => root.unmount());
  toast.dismiss();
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
  assert.deepEqual(
    activeToasts().filter((one) => one.type === 'error'),
    [],
  );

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

it('offers only the roles the viewer may hand out', async () => {
  const options = async () => {
    await press('[role="combobox"]', 'Member', 'ArrowDown');
    const names = [...document.querySelectorAll('[role="option"]')].map((one) => one.textContent);
    await press('[role="option"]', 'Member', 'Enter');
    return names;
  };
  assert.deepEqual(await options(), ['Member', 'Lead', 'Owner']);

  await render(memberMatrix as Permissions);
  assert.deepEqual(await options(), ['Member']);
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

it('separates picked names in every locale', async () => {
  const { default: MemberPicker } = await import('./MemberPicker');
  const picked = candidates
    .slice(0, 3)
    .map((candidate) => ({ kind: 'member' as const, candidate }));

  for (const locale of LOCALES) {
    for (const value of [picked.slice(0, 2), picked]) {
      await act(async () =>
        root.render(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ common, members }}>
            <MemberPicker
              candidates={candidates}
              value={value}
              onToggle={() => {}}
              query=""
              onQueryChange={() => {}}
              invite={null}
              canAdd
              canInvite
              ownerPicked={false}
              disabled={false}
            />
          </NextIntlClientProvider>,
        ),
      );
      const label = document.querySelector('[role="combobox"]')!.textContent!;
      assert.match(label, /ann.*\S.*bob/, `${locale} (2): ${JSON.stringify(label)}`);
      if (value.length === 3) {
        assert.match(label, /bob.*\S.*eve/, `${locale} (3): ${JSON.stringify(label)}`);
      }
      if (locale === 'ru' && value.length === 2) assert.equal(label, 'ann, bob');
      if (locale === 'zh-CN' && value.length === 2) assert.equal(label, 'ann、bob');
    }
  }
});

it('stays open while adding members and lets the user close once finished', async () => {
  let release!: () => void;
  holdPosts = new Promise<void>((resolve) => {
    release = resolve;
  });
  refused = ['bob'];

  await click('[cmdk-item]', 'ann');
  await click('[cmdk-item]', 'bob');
  const submitButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
    button.textContent?.includes('Add to project'),
  )!;
  await act(async () => submitButton.click());
  await settle();

  const pressEscape = async () => {
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    await settle();
  };
  const clickOutside = async () => {
    const target = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    });
    await settle();
  };

  assert.equal(document.querySelector('button[aria-label="Close"]'), null);
  assert.equal(submitButton.disabled, true);
  await pressEscape();
  await clickOutside();
  assert.equal(closed, 0);

  release();
  await settle();

  assert.equal(closed, 0);
  assert.equal(rows().length, 1);
  assert.match(rows()[0]!, /bob@example\.com is already in this project/);
  assert.ok(document.querySelector('button[aria-label="Close"]'));

  await pressEscape();
  assert.equal(closed, 1);
  await clickOutside();
  assert.equal(closed, 2);
  await click('button', 'Close');
  assert.equal(closed, 3);
});

it('toasts a refusal when the dialog unmounts before the request finishes', async () => {
  let release!: () => void;
  holdPosts = new Promise<void>((resolve) => {
    release = resolve;
  });
  refused = ['bob'];

  await click('[cmdk-item]', 'ann');
  await click('[cmdk-item]', 'bob');
  await click('button', 'Add to project');

  await act(async () => root.render(null));
  release();
  await settle();

  assert.deepEqual(activeToasts(), [
    { type: 'success', title: 'Member added', description: undefined },
    {
      type: 'error',
      title: 'bob@example.com is already in this project',
      description: undefined,
    },
  ]);
});

it('toasts every refused person and reason when several fail after the dialog unmounts', async () => {
  let release!: () => void;
  holdPosts = new Promise<void>((resolve) => {
    release = resolve;
  });
  refusedCodes = {
    bob: 'ALREADY_PROJECT_MEMBER',
    'bad@blocked.test': 'EMAIL_DOMAIN_NOT_ALLOWED',
  };

  await click('[cmdk-item]', 'ann');
  await click('[cmdk-item]', 'bob');
  await type('bad@blocked.test');
  await click('[cmdk-item]', 'Invite bad@blocked.test');
  await click('button', 'Add to project');

  await act(async () => root.render(null));
  release();
  await settle();

  assert.deepEqual(activeToasts(), [
    { type: 'success', title: 'Member added', description: undefined },
    {
      type: 'error',
      title: '2 people could not be added',
      description:
        "bob@example.com is already in this project\nbad@blocked.test is at a domain this instance doesn't allow",
    },
  ]);
});
