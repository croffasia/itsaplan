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

it('reviews shared files on a phone and continues after one upload fails without creating twice', async () => {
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
  let closed = 0;
  let claims = 0;
  const writes: string[] = [];
  const uploads: string[] = [];
  const created: number[] = [];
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
      return Response.json({ id: 27, ...body });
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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(qk.storageSettings, { maxAttachmentMb: 2, attachmentMimeTypes: ['image/*'] });
  const project = {
    project: { id: 1, ref: 'team.MKT', name: 'Market', teamName: 'Design' },
    columns: [{ id: 1, name: 'Todo', color: '#888888' }],
    issueTemplates: [],
    customFields: [],
    plannedCycles: [],
    issueTypes: [],
    assignees: [],
    labels: [],
  } as unknown as ProjectDetail;
  const files = [
    new File(['a'], 'notes.txt', { type: 'text/plain' }),
    new File([], 'empty.jpg', { type: 'image/jpeg' }),
    new File(['b'], 'photo.jpg', { type: 'image/jpeg' }),
    new File(['c'], 'screen.png', { type: 'image/png' }),
  ];
  try {
    const { default: NewIssueModal } = await import('./NewIssueModal');
    await act(async () =>
      root.render(
        <StrictMode>
          <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider
                locale="en"
                timeZone="UTC"
                messages={{ common, issue }}
                onError={() => {}}
              >
                <NewIssueModal
                  project={project}
                  defaults={{ title: 'Shared page', description: 'https://example.org/' }}
                  initialFiles={files}
                  beforeCreate={async () => ++claims === 1}
                  onCreated={(value) => created.push(value.id)}
                  onClose={() => {
                    closed++;
                  }}
                />
              </NextIntlClientProvider>
            </QueryClientProvider>
          </AppRouterContext.Provider>
        </StrictMode>,
      ),
    );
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
    assert.deepEqual(writes, []);
    await act(async () => {
      submit.click();
      submit.click();
      document.querySelector<HTMLButtonElement>('header button:first-child')!.click();
    });
    assert.equal(closed, 0);
    assert.equal(claims, 1);
    assert.deepEqual(writes, [
      '/projects/team.MKT/issues',
      '/issues/27/attachments',
      '/issues/27/attachments',
    ]);
    assert.deepEqual(uploads, ['photo.jpg', 'screen.png']);
    assert.deepEqual(created, [27]);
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
