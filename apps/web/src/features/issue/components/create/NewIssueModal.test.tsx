import assert from 'node:assert/strict';
import { it } from 'node:test';
import { StrictMode, act } from 'react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';

type Share = {
  created: string[];
  writes: string[];
  uploads: string[];
  claims: () => number;
  submit: () => HTMLButtonElement;
  title: () => HTMLInputElement;
  type: (value: string) => void;
  removeButtons: () => number;
  remove: (name: string) => void;
  pick: (name: string) => Promise<void>;
  refresh: (projects: unknown[]) => Promise<void>;
  market: unknown;
  operations: unknown;
};

async function withShare(failFirstClaim: boolean, run: (share: Share) => Promise<void>) {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  Object.defineProperties(win, {
    innerWidth: { value: 390 },
    matchMedia: {
      value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    },
    __ITSAPLAN_ENV__: { value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' } },
  });
  win.Element.prototype.scrollIntoView = () => {};
  win.Range.prototype.getClientRects = () => [] as never;
  win.Range.prototype.getBoundingClientRect = () => new win.DOMRect();
  let claims = 0;
  const writes: string[] = [];
  const uploads: string[] = [];
  const created: string[] = [];
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  const globals: Record<string, unknown> = {
    window: win,
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path.includes('lost.LST')) return Response.json({ error: 'Offline' }, { status: 503 });
      if (init?.method !== 'POST') return Response.json(null);
      writes.push(path);
      if (init.body instanceof FormData) {
        uploads.push((init.body.get('file') as File).name);
        if (uploads.length === 1) return Response.json({ error: 'Upload failed' }, { status: 502 });
        return Response.json({ url: '/attachments/photo/raw' });
      }
      const body = JSON.parse(String(init.body));
      assert.equal(body.title, 'Shared page');
      assert.equal(body.description, '<https://example.org/> a\\|b\n\n- one');
      return Response.json({ id: 27, sequenceNumber: 42, ...body });
    },
  };
  for (const key of [
    'document',
    'navigator',
    'localStorage',
    'HTMLElement',
    'HTMLInputElement',
    'Element',
    'Node',
    'NodeFilter',
    'DocumentFragment',
    'Event',
    'CustomEvent',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
  ])
    globals[key] = win[key as keyof typeof win];
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.querySelector('#root')!);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(qk.storageSettings, { maxAttachmentMb: 2, attachmentMimeTypes: ['image/*'] });
  const project = {
    project: { id: 1, ref: 'team.MKT', name: 'Market', teamName: 'Design', workspaceSlug: 'acme' },
    viewer: { role: 'owner' },
    columns: [{ id: 1, name: 'Todo', color: '#888888' }],
    issueTemplates: [],
    customFields: [],
    plannedCycles: [],
    issueTypes: [],
    assignees: [],
    labels: [],
  } as unknown as ProjectDetail;
  const other = { ...project.project, id: 2, ref: 'ops.OPS', name: 'Operations' };
  const readOnly = { ...project.project, id: 3, ref: 'docs.DOC', name: 'Handbook' };
  const lost = { ...project.project, id: 4, ref: 'lost.LST', name: 'Unreachable' };
  const createOnly = { ...project.project, id: 5, ref: 'help.HLP', name: 'Support' };
  const all = [project.project, other, readOnly, lost, createOnly];
  client.setQueryData(qk.projects, all);
  client.setQueryData(qk.project(readOnly.ref), {
    ...project,
    project: readOnly,
    viewer: { role: 'member' },
    permissions: {},
  });
  client.setQueryData(qk.project(createOnly.ref), {
    ...project,
    project: createOnly,
    viewer: { role: 'member' },
    permissions: { work_items: { read: true, create: true, edit: false } },
  });
  client.setQueryData(qk.project(other.ref), { ...project, project: other });
  client.setQueryData(qk.project(project.project.ref), project);
  const files = [
    new File(['a'], 'notes.txt', { type: 'text/plain' }),
    new File([], 'empty.jpg', { type: 'image/jpeg' }),
    new File(['b'], 'photo.jpg', { type: 'image/jpeg' }),
    new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
  ];
  const form = new FormData();
  form.set('title', 'Original title');
  // The editor adds a paragraph under a list. The untouched text must still be sent as it was.
  form.set('text', 'https://example.org/ a|b\n\n- one');
  for (const file of files) form.append('files', file);
  const cache = {
    match: async () => ({
      formData: async () => form,
      headers: new Headers({ expires: new Date(Date.now() + 60_000).toUTCString() }),
    }),
    delete: async () => {
      if (++claims === 1 && failFirstClaim) throw new Error('Cache unavailable');
      return true;
    },
  };
  Object.defineProperty(win, 'caches', { value: { open: async () => cache } });
  try {
    const { default: ShareTargetPage } = await import('../../ShareTargetPage');
    await act(async () =>
      root.render(
        <StrictMode>
          <AppRouterContext.Provider
            value={
              { push() {}, prefetch() {}, replace: (url: string) => created.push(url) } as never
            }
          >
            <QueryClientProvider client={client}>
              <NextIntlClientProvider
                locale="en"
                timeZone="UTC"
                messages={{ common, issue }}
                onError={() => {}}
              >
                <ShareTargetPage id={crypto.randomUUID()} />
              </NextIntlClientProvider>
            </QueryClientProvider>
          </AppRouterContext.Provider>
        </StrictMode>,
      ),
    );
    const setValue = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
    const title = () =>
      document.querySelector<HTMLInputElement>(
        'input[placeholder="' + issue.create.titlePlaceholder + '"]',
      )!;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    await run({
      created,
      writes,
      uploads,
      claims: () => claims,
      submit: () => document.querySelector<HTMLButtonElement>('header > button:last-child')!,
      title,
      type: (value) =>
        act(() => {
          setValue.call(title(), value);
          title().dispatchEvent(new win.Event('input', { bubbles: true }));
        }),
      removeButtons: () => document.querySelectorAll('[aria-label^="Remove "]').length,
      remove: (name) =>
        act(() =>
          document.querySelector<HTMLButtonElement>(`[aria-label="Remove ${name}"]`)!.click(),
        ),
      pick: async (name) => {
        await act(async () =>
          [...document.querySelectorAll('button')]
            .find((button) => button.textContent?.startsWith(issue.create.pickProject))!
            .click(),
        );
        const row = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')].find(
          (item) => item.textContent === name,
        );
        assert.ok(row, name);
        await act(async () => {
          row.click();
          await settle();
        });
      },
      refresh: async (projects) => {
        await act(async () => {
          client.setQueryData(qk.projects, projects);
          await settle();
        });
      },
      market: project.project,
      operations: other,
    });
  } finally {
    act(() => root.unmount());
    client.clear();
    // Better Auth detaches its window listeners a second after unmount.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    win.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

it('keeps a mobile share while the project changes and retries without duplicate uploads', async () => {
  await withShare(true, async (share) => {
    const text = () => document.body.textContent ?? '';
    assert.ok(text().includes('Market'));
    assert.equal(share.title().value, 'Original title');
    assert.equal(share.removeButtons(), 4);
    assert.equal(share.submit().disabled, true);
    share.remove('notes.txt');
    assert.equal(share.submit().disabled, true);
    assert.ok(text().includes(common.attachmentPreview.empty));
    share.remove('empty.jpg');
    assert.equal(share.submit().disabled, false);
    share.type('Shared page');
    // The photo is previewed. The SVG is only listed: its script could run in a tab of its own.
    assert.deepEqual(
      [...document.querySelectorAll<HTMLImageElement>('img[src^="blob:"]')].map(
        (image) => image.alt,
      ),
      ['photo.jpg'],
    );

    // The text can come from another site, so Enter does not create the issue.
    act(() => {
      share.title().focus();
      share
        .title()
        .dispatchEvent(
          new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
    });
    assert.equal(share.claims(), 0);
    assert.deepEqual(share.writes, []);

    // A project that does not load leaves the form as it was.
    const before = share.title();
    await share.pick('Unreachable');
    assert.ok(text().includes('Offline'));
    assert.equal(share.title(), before);
    assert.equal(share.submit().disabled, false);

    await share.pick('Handbook');
    assert.ok(text().includes(issue.shareTarget.denied));
    assert.equal(share.submit().disabled, true);
    await share.pick('Operations');
    assert.equal(share.title().value, 'Shared page');
    assert.equal(share.removeButtons(), 2);
    assert.equal(share.submit().disabled, false);

    // A refetch of the list neither moves the form to another project nor drops the edits.
    const form = share.title();
    await share.refresh([share.market]);
    assert.equal(share.title(), form);
    assert.equal(form.value, 'Shared page');
    await share.refresh([share.market, share.operations]);

    await act(async () => share.submit().click());
    assert.deepEqual(share.writes, []);
    assert.equal(share.claims(), 1);
    assert.ok(text().includes(issue.shareTarget.unavailable));
    assert.equal(share.title().value, 'Shared page');
    assert.equal(share.removeButtons(), 2);

    await act(async () => {
      share.submit().click();
      share.submit().click();
    });
    assert.equal(share.claims(), 2);
    assert.deepEqual(share.writes, [
      '/projects/ops.OPS/issues',
      '/issues/27/attachments',
      '/issues/27/attachments',
    ]);
    assert.deepEqual(share.uploads, ['photo.jpg', 'logo.svg']);
    assert.deepEqual(share.created, ['/acme/ops/issue/OPS-42']);
  });
});

it('blocks a mobile share while it holds files the person may not attach', async () => {
  await withShare(false, async (share) => {
    const text = () => document.body.textContent ?? '';
    for (const name of ['notes.txt', 'empty.jpg', 'logo.svg']) share.remove(name);
    share.type('Shared page');
    await share.pick('Support');
    assert.ok(text().includes(issue.create.cannotAttach));
    assert.equal(share.submit().disabled, true);
    share.remove('photo.jpg');
    assert.equal(share.submit().disabled, false);

    // The form offers no way to add another one.
    assert.equal(document.querySelector('input[type=file][multiple]'), null);
    assert.equal(share.claims(), 0);

    await act(async () => share.submit().click());
    assert.deepEqual(share.writes, ['/projects/help.HLP/issues']);
    assert.deepEqual(share.created, ['/acme/help/issue/HLP-42']);
  });
});

it('discards a mobile share when the form is closed', async () => {
  await withShare(false, async (share) => {
    await act(async () =>
      document.querySelector<HTMLButtonElement>('header > button:first-child')!.click(),
    );
    assert.equal(share.claims(), 1);
    assert.deepEqual(share.writes, []);
    assert.deepEqual(share.created, ['/']);
  });
});

it('stays where the person went when they close the form while it saves', async () => {
  await withShare(false, async (share) => {
    share.remove('notes.txt');
    share.remove('empty.jpg');
    share.type('Shared page');
    await act(async () => {
      share.submit().click();
      document.querySelector<HTMLButtonElement>('header > button:first-child')!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    assert.deepEqual(share.writes, [
      '/projects/team.MKT/issues',
      '/issues/27/attachments',
      '/issues/27/attachments',
    ]);
    assert.deepEqual(share.created, ['/']);
  });
});

it('keeps the images and videos of the description when the project changes', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  Object.defineProperties(win, {
    innerWidth: { value: 390 },
    matchMedia: {
      value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    },
    __ITSAPLAN_ENV__: { value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' } },
  });
  win.Element.prototype.scrollIntoView = () => {};
  win.Range.prototype.getClientRects = () => [] as never;
  win.Range.prototype.getBoundingClientRect = () => new win.DOMRect();
  const writes: { path: string; description?: string }[] = [];
  let stored = 0;
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  const globals: Record<string, unknown> = {
    window: win,
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (!init?.method || init.method === 'GET') return Response.json(null);
      if (init.body instanceof FormData) {
        writes.push({ path });
        return Response.json({ url: `/attachments/${++stored}/raw` });
      }
      const body = JSON.parse(String(init.body));
      writes.push({ path, description: body.description ?? body.patch?.description });
      return Response.json({ id: 27, sequenceNumber: 42, ...body });
    },
  };
  for (const key of [
    'document',
    'navigator',
    'localStorage',
    'HTMLElement',
    'HTMLInputElement',
    'Element',
    'Node',
    'NodeFilter',
    'DocumentFragment',
    'Event',
    'CustomEvent',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
  ])
    globals[key] = win[key as keyof typeof win];
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.querySelector('#root')!);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(qk.storageSettings, {
    maxAttachmentMb: 2,
    attachmentMimeTypes: ['image/*', 'video/*'],
  });
  const project = {
    project: { id: 1, ref: 'team.MKT', name: 'Market', teamName: 'Design', workspaceSlug: 'acme' },
    viewer: { role: 'owner' },
    columns: [{ id: 1, name: 'Todo', color: '#888888' }],
    issueTemplates: [],
    customFields: [],
    plannedCycles: [],
    issueTypes: [],
    assignees: [],
    labels: [],
  } as unknown as ProjectDetail;
  const other = { ...project.project, id: 2, ref: 'ops.OPS', name: 'Operations' };
  client.setQueryData(qk.projects, [project.project, other]);
  client.setQueryData(qk.project(other.ref), { ...project, project: other });
  client.setQueryData(qk.project(project.project.ref), project);
  const form = new FormData();
  form.set('title', 'Broken checkout');
  form.set('text', 'Steps to reproduce');
  const cache = {
    match: async () => ({
      formData: async () => form,
      headers: new Headers({ expires: new Date(Date.now() + 60_000).toUTCString() }),
    }),
    delete: async () => true,
  };
  Object.defineProperty(win, 'caches', { value: { open: async () => cache } });
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  const embeds = () => {
    const editor = document.querySelector('.ProseMirror[contenteditable="true"]')!;
    return {
      text: editor.textContent,
      images: editor.querySelectorAll('img[src^="blob:"]').length,
      videos: editor.querySelectorAll('video[src^="blob:"]').length,
    };
  };
  try {
    const { default: ShareTargetPage } = await import('../../ShareTargetPage');
    await act(async () =>
      root.render(
        <StrictMode>
          <AppRouterContext.Provider value={{ push() {}, prefetch() {}, replace() {} } as never}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider
                locale="en"
                timeZone="UTC"
                messages={{ common, issue }}
                onError={() => {}}
              >
                <ShareTargetPage id={crypto.randomUUID()} />
              </NextIntlClientProvider>
            </QueryClientProvider>
          </AppRouterContext.Provider>
        </StrictMode>,
      ),
    );
    await settle();
    // Pasted outside the editor, the files go in at the caret of the description.
    const paste = new win.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        files: [
          new File(['png'], 'screen.png', { type: 'image/png' }),
          new File(['mp4'], 'recording.mp4', { type: 'video/mp4' }),
        ],
      },
    });
    await act(async () => document.body.dispatchEvent(paste));
    await settle();
    const shown = { text: 'Steps to reproduce', images: 1, videos: 1 };
    assert.deepEqual(embeds(), shown);

    await act(async () =>
      [...document.querySelectorAll('button')]
        .find((button) => button.textContent?.startsWith(issue.create.pickProject))!
        .click(),
    );
    const row = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')].find(
      (item) => item.textContent === 'Operations',
    );
    assert.ok(row);
    await act(async () => row.click());
    await settle();
    assert.deepEqual(embeds(), shown);

    await act(async () =>
      document.querySelector<HTMLButtonElement>('header > button:last-child')!.click(),
    );
    await settle();
    assert.deepEqual(writes, [
      { path: '/projects/ops.OPS/issues', description: 'Steps to reproduce' },
      { path: '/issues/27/attachments' },
      { path: '/issues/27/attachments' },
      {
        path: '/issues/27',
        description:
          '![screen.png](/media/attachments/1/raw)\n\n<video src="/media/attachments/2/raw" controls></video>\n\nSteps to reproduce',
      },
    ]);
  } finally {
    act(() => root.unmount());
    client.clear();
    // Better Auth detaches its window listeners a second after unmount.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    win.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
