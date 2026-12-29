import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

// public/sw.js runs in a service worker, so it is evaluated here against a stand-in for its
// global scope: its listeners, the app windows and the cache of shared drafts.

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://planner.test';

type Listener = (event: Record<string, unknown>) => void;

interface FakeWindow {
  focused: boolean;
  focus: () => Promise<FakeWindow>;
  navigate: (url: string) => Promise<FakeWindow>;
}

let listeners: Map<string, Listener>;
let shown: { title: string; options: Record<string, unknown> }[];
let windows: FakeWindow[];
let actions: string[];
let drafts: Map<string, Response>;

function appWindow(focused = false): FakeWindow {
  const win: FakeWindow = {
    focused,
    focus: async () => (actions.push('focus'), win),
    navigate: async (url) => (actions.push(`navigate ${url}`), win),
  };
  return win;
}

beforeEach(() => {
  listeners = new Map();
  shown = [];
  windows = [];
  actions = [];
  drafts = new Map();
  const scope = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: async () => {},
    registration: {
      // Copied into this realm: an object built in the worker's context has that context's
      // prototype, and a strict deepEqual tells the two apart.
      showNotification: async (title: string, options: Record<string, unknown>) =>
        void shown.push({ title, options: structuredClone(options) }),
    },
    clients: {
      claim: async () => {},
      matchAll: async () => windows,
      openWindow: async (url: string) => void actions.push(`open ${url}`),
    },
  };
  const caches = {
    open: async (name: string) => {
      assert.equal(name, 'itsaplan-share-target-v1');
      return {
        keys: async () => [...drafts.keys()].map((key) => new Request(key)),
        match: async (key: Request) => drafts.get(key.url),
        delete: async (key: Request) => drafts.delete(key.url),
        put: async (key: string, value: Response) => drafts.set(key, value),
      };
    },
  };
  runInNewContext(source, { self: scope, URL, Response, crypto, caches, TextEncoder });
});

// Runs one event through the worker and waits for what it handed to waitUntil.
async function dispatch(type: string, event: Record<string, unknown>) {
  let pending: Promise<unknown> = Promise.resolve();
  listeners.get(type)!({ ...event, waitUntil: (work: Promise<unknown>) => (pending = work) });
  await pending;
}

const push = (data: string) =>
  dispatch('push', {
    data: { json: () => JSON.parse(data), text: () => data },
  });

const click = (url: unknown) =>
  dispatch('notificationclick', { notification: { data: { url }, close: () => {} } });

describe('sw.js', () => {
  it('shows a push with its tag, its url and the app icon', async () => {
    await push(
      JSON.stringify({
        title: 'MKT-7 Fix login',
        body: 'Mentioned by Ada',
        url: `${ORIGIN}/acme/issue/MKT-7`,
        tag: 'inbox-12',
      }),
    );

    assert.deepEqual(shown, [
      {
        title: 'MKT-7 Fix login',
        options: {
          body: 'Mentioned by Ada',
          tag: 'inbox-12',
          data: { url: `${ORIGIN}/acme/issue/MKT-7` },
          icon: '/icon-192.png',
        },
      },
    ]);
  });

  it('shows a plain text push, as DevTools sends one, as the body', async () => {
    await push('Test push message from DevTools.');

    assert.equal(shown[0]!.options.body, 'Test push message from DevTools.');
  });

  it('focuses an open window of the app and takes it to the item', async () => {
    windows = [appWindow(), appWindow(true)];

    await click(`${ORIGIN}/acme/issue/MKT-7#comment-5`);

    assert.deepEqual(actions, ['focus', `navigate ${ORIGIN}/acme/issue/MKT-7#comment-5`]);
  });

  it('opens a window at the item when none is open', async () => {
    await click(`${ORIGIN}/acme/issue/MKT-7`);

    assert.deepEqual(actions, [`open ${ORIGIN}/acme/issue/MKT-7`]);
  });

  it('opens the start page for a url outside the app', async () => {
    await click('https://elsewhere.test/phish');
    await click(undefined);

    assert.deepEqual(actions, ['open /', 'open /']);
  });
});

const target = ORIGIN + '/issue/share-target';

function intercept(request: Request) {
  let result: Promise<Response> | undefined;
  listeners.get('fetch')!({
    request,
    respondWith: (response: Promise<Response>) => (result = response),
  });
  return result;
}

async function share(form: FormData, headers: Record<string, string> = {}) {
  const response = await intercept(new Request(target, { method: 'POST', body: form, headers }));
  assert.equal(response?.status, 303);
  const location = new URL(response.headers.get('location')!);
  assert.equal(location.origin + location.pathname, target);
  return location.searchParams.get('draft')!;
}

describe('share target', () => {
  it('leaves ordinary requests to the network', () => {
    assert.equal(intercept(new Request(target)), undefined);
    for (const url of [target + '/other', 'https://elsewhere.test/issue/share-target']) {
      assert.equal(intercept(new Request(url, { method: 'POST' })), undefined);
    }
  });

  it('keeps the text and files of concurrent shares separate on this device', async () => {
    const form = new FormData();
    form.set('title', 'New issue');
    form.set('text', 'A comment');
    form.set('url', 'https://example.org');
    form.append('files', new File(['photo'], 'a.jpg', { type: 'image/jpeg' }));
    form.append('files', new File(['pages'], 'b.pdf', { type: 'application/pdf' }));
    const link = new FormData();
    link.set('text', 'https://example.org/page');
    const [first, second] = await Promise.all([share(form, { origin: 'null' }), share(link)]);
    assert.notEqual(first, second);
    assert.match(first, /^[0-9a-f-]{36}$/);
    assert.equal(drafts.size, 2);
    const entry = drafts.get(target + '/' + first)!;
    const expires = Date.parse(entry.headers.get('Expires')!);
    assert.ok(expires > Date.now() && expires <= Date.now() + 15 * 60_000);
    const result = await entry.formData();
    assert.equal(result.get('title'), 'New issue');
    assert.equal(result.get('text'), 'A comment');
    assert.equal(result.get('url'), 'https://example.org');
    const files = result.getAll('files') as File[];
    assert.deepEqual(
      files.map((file) => file.name),
      ['a.jpg', 'b.pdf'],
    );
    assert.deepEqual(await Promise.all(files.map((file) => file.text())), ['photo', 'pages']);
    const other = await drafts.get(target + '/' + second)!.formData();
    assert.equal(other.get('text'), 'https://example.org/page');
  });

  it('clears expired drafts and keeps unclaimed ones until they expire', async () => {
    const form = new FormData();
    form.append('files', new File(['a'], 'one.png'));
    const old = target + '/' + (await share(form));
    const recent = target + '/' + (await share(form));
    drafts.get(old)!.headers.set('Expires', new Date(0).toUTCString());
    await share(form);
    assert.equal(drafts.has(old), false);
    assert.equal(drafts.has(recent), true);
    assert.equal(drafts.size, 2);
  });

  it('keeps only the newest drafts, so repeated shares cannot fill the storage', async () => {
    const form = new FormData();
    form.set('text', 'Hello');
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await share(form));
    assert.deepEqual(
      [...drafts.keys()],
      ids.slice(-3).map((id) => target + '/' + id),
    );
  });

  it('drops an empty file placeholder while retaining shared text', async () => {
    const form = new FormData();
    form.set('text', 'Some text');
    form.append('files', new File([], ''));
    const id = await share(form);
    const result = await drafts.get(target + '/' + id)!.formData();
    assert.equal(result.get('text'), 'Some text');
    assert.deepEqual(result.getAll('files'), []);
  });

  it('rejects excessive text and duplicate scalar fields', async () => {
    const form = new FormData();
    form.set('text', 'x'.repeat(50_001));
    assert.equal(await share(form), 'too-long');
    form.set('text', 'First');
    form.append('text', 'Second');
    assert.equal(await share(form), 'error');
    assert.equal(drafts.size, 0);
  });

  it('reports a full cache without forwarding the files to the server', async () => {
    drafts.set = () => {
      throw new Error('Quota exceeded');
    };
    const form = new FormData();
    form.append('files', new File(['a'], 'one.png'));
    assert.equal(await share(form), 'error');
    assert.equal(drafts.size, 0);
  });

  it('refuses malformed, empty, foreign and excessive shares without saving a partial draft', async () => {
    const form = new FormData();
    assert.equal(await share(form), 'error');
    form.set('text', 'Hello');
    assert.equal(await share(form, { origin: 'https://elsewhere.test' }), 'error');
    assert.equal(await share(form, { 'content-type': 'text/plain' }), 'error');
    assert.equal(await share(form, { 'content-length': '99999999' }), 'too-large');
    for (let i = 0; i < 11; i++) form.append('files', new File(['a'], 'one.png'));
    assert.equal(await share(form), 'too-large');
    assert.equal(drafts.size, 0);
  });
});
