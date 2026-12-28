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

it('keeps the reviewed project and retries a mobile share without duplicate uploads', () =>
  reviewShare(true));

it('checks files added during review before claiming a shared link', () => reviewShare(false));

async function reviewShare(withFiles: boolean) {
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
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json(null);
      const path = new URL(String(input)).pathname;
      writes.push(path);
      if (init.body instanceof FormData) {
        uploads.push((init.body.get('file') as File).name);
        if (uploads.length === 1) return Response.json({ error: 'Upload failed' }, { status: 502 });
        return Response.json({ url: '/attachments/photo/raw' });
      }
      const body = JSON.parse(String(init.body));
      assert.equal(body.title, 'Shared page');
      assert.equal(body.description, 'https://example.org/');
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
    viewer: { role: withFiles ? 'owner' : 'member' },
    permissions: { work_items: { read: true, create: true, edit: false } },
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
  const files = [
    new File(['a'], 'notes.txt', { type: 'text/plain' }),
    new File([], 'empty.jpg', { type: 'image/jpeg' }),
    new File(['b'], 'photo.jpg', { type: 'image/jpeg' }),
    new File(['c'], 'screen.png', { type: 'image/png' }),
  ];
  const form = new FormData();
  form.set('title', withFiles ? 'Original title' : 'Shared page');
  form.set('url', 'https://example.org/');
  if (withFiles) for (const file of files) form.append('files', file);
  const cache = {
    match: async () => ({
      formData: async () => form,
      headers: new Headers({ expires: new Date(Date.now() + 60_000).toUTCString() }),
    }),
    delete: async () => {
      if (++claims === 1 && withFiles) throw new Error('Cache unavailable');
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
    const review = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === issue.shareTarget.review,
    )!;
    assert.ok(review);
    assert.equal(review.disabled, false);
    if (!withFiles) {
      await act(async () => review.click());
      const submit = document.querySelector<HTMLButtonElement>('header button:last-child')!;
      const input = document.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
      Object.defineProperty(input, 'files', { value: [files[2]] });
      act(() => input.dispatchEvent(new win.Event('change', { bubbles: true })));
      assert.ok(document.querySelector('[aria-label="Remove photo.jpg"]'));
      await act(async () => submit.click());
      assert.equal(claims, 0);
      assert.deepEqual(writes, []);
      assert.ok(document.body.textContent?.includes(issue.shareTarget.cannotAttach));
      act(() =>
        document.querySelector<HTMLButtonElement>('[aria-label="Remove photo.jpg"]')!.click(),
      );
      await act(async () => submit.click());
      assert.deepEqual(writes, ['/projects/team.MKT/issues']);
      assert.equal(claims, 1);
      assert.deepEqual(created, ['/acme/team/issue/MKT-42']);
      return;
    }
    const picker = document.querySelector('select')!;
    function pick(ref: string) {
      act(() => {
        picker.value = ref;
        picker.dispatchEvent(new win.Event('change', { bubbles: true }));
      });
    }
    async function refresh(projects: ProjectDetail['project'][]) {
      await act(async () => {
        client.setQueryData(qk.projects, projects);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    pick(other.ref);
    assert.equal(picker.value, other.ref);
    await refresh([project.project, { ...other, isHidden: true }]);
    assert.equal(picker.value, '');
    assert.equal(review.disabled, true);
    assert.equal(claims, 0);
    // A different project may also reuse the old ref before its detail query updates.
    await refresh([project.project, { ...other, id: 3 }]);
    assert.equal(picker.value, '');
    pick(other.ref);
    assert.equal(review.disabled, true);
    pick(project.project.ref);
    assert.equal(review.disabled, false);
    await act(async () => review.click());
    const submit = document.querySelector<HTMLButtonElement>('header button:last-child')!;
    assert.equal(submit.textContent, issue.create.submitShort);
    assert.equal(submit.disabled, true);
    assert.ok(document.body.textContent?.includes('notes.txt'));
    assert.equal(document.querySelectorAll('[aria-label^="Remove "]').length, 4);
    act(() =>
      document.querySelector<HTMLButtonElement>('[aria-label="Remove notes.txt"]')!.click(),
    );
    assert.equal(submit.disabled, true);
    assert.ok(document.body.textContent?.includes(common.attachmentPreview.empty));
    act(() =>
      document.querySelector<HTMLButtonElement>('[aria-label="Remove empty.jpg"]')!.click(),
    );
    assert.equal(submit.disabled, false);
    const title = document.querySelector<HTMLInputElement>(
      'input[placeholder="' + issue.create.titlePlaceholder + '"]',
    )!;
    const setTitle = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setTitle.call(title, 'Shared page');
      title.dispatchEvent(new win.Event('input', { bubbles: true }));
    });
    await refresh([other, { ...project.project, id: 3, isHidden: true }]);
    await act(async () => submit.click());
    assert.equal(claims, 0);
    assert.deepEqual(writes, []);
    await refresh([other]);
    assert.equal(picker.value, project.project.ref);
    await act(async () => submit.click());
    assert.equal(claims, 0);
    assert.deepEqual(writes, []);
    await refresh([other, project.project]);
    async function refreshDetail(id: number) {
      await act(async () => {
        client.setQueryData(qk.project(project.project.ref), {
          ...project,
          project: { ...project.project, id },
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    await refreshDetail(3);
    assert.equal(submit.isConnected, true);
    await act(async () => submit.click());
    assert.equal(claims, 0);
    assert.deepEqual(writes, []);
    assert.equal(title.value, 'Shared page');
    await refreshDetail(project.project.id);
    await act(async () => submit.click());
    assert.deepEqual(writes, []);
    assert.equal(claims, 1);
    assert.ok(document.body.textContent?.includes(issue.shareTarget.unavailable));
    assert.equal(document.querySelectorAll('[aria-label^="Remove "]').length, 2);
    assert.equal(submit.isConnected, true);
    assert.equal(title.value, 'Shared page');
    assert.equal(submit.disabled, false);
    await act(async () => {
      submit.click();
      submit.click();
      document.querySelector<HTMLButtonElement>('header button:first-child')!.click();
    });
    assert.equal(claims, 2);
    assert.deepEqual(writes, [
      '/projects/team.MKT/issues',
      '/issues/27/attachments',
      '/issues/27/attachments',
    ]);
    assert.deepEqual(uploads, ['photo.jpg', 'screen.png']);
    assert.deepEqual(created, ['/acme/team/issue/MKT-42']);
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
