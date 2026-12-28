import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import documents from '../../../../../messages/en/documents.json';

const keys = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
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
const page = { spaceKey: 'team', documentId: 17 };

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
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.mentionCandidates({ ...page, on: 'document', place: 'comment' }), []);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // Tiptap removes window listeners on the next tick.
  await new Promise<void>((resolve) => setTimeout(resolve, 5));
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function show(box: ReactNode) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, documents }}>
          <RelativeTimeProvider>
            <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
              {box}
            </AppRouterContext.Provider>
          </RelativeTimeProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  return document.querySelector('textarea')!;
}

async function enter(field: HTMLTextAreaElement, options: KeyboardEventInit = {}) {
  await act(async () => {
    field.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        ...options,
      }),
    );
  });
}

async function typeText(field: HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
      field,
      value,
    );
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function replyBox(busy: boolean) {
  const { default: Reply } = await import('./DocumentCommentReply');
  const sent: string[] = [];
  const field = await show(
    <Reply
      {...page}
      placeholder="Reply"
      value="one"
      busy={busy}
      onValueChange={() => {}}
      onReply={async (text) => {
        sent.push(text);
      }}
    />,
  );
  return { sent, field };
}

it('Enter cannot submit a pending reply a second time', async () => {
  const { sent, field } = await replyBox(true);
  await enter(field);
  assert.deepEqual(sent, []);
});

it('Enter confirms composition without posting the unfinished reply', async () => {
  const { sent, field } = await replyBox(false);
  await enter(field, { isComposing: true });
  await enter(field, { shiftKey: true });
  assert.deepEqual(sent, []);
  await enter(field);
  assert.deepEqual(sent, ['one']);
});

it('the shortcut sends a selection comment once and leaves it available after a failure', async () => {
  const { default: Draft } = await import('./DocumentCommentDraft');
  const sent: string[] = [];
  const draft = (busy: boolean, failed = false) => (
    <Draft
      {...page}
      quote="line"
      busy={busy}
      failed={failed}
      onCancel={() => {}}
      onSubmit={(text) => sent.push(text)}
    />
  );
  const field = await show(draft(false));
  await typeText(field, 'one');
  await enter(field, { ctrlKey: true });
  await show(draft(true));
  await enter(field, { ctrlKey: true });
  assert.deepEqual(sent, ['one']);
  assert.equal(field.readOnly, true);
  await show(draft(false, true));
  assert.equal(field.value, 'one');
  assert.equal(field.readOnly, false);
  await enter(field, { metaKey: true });
  assert.deepEqual(sent, ['one', 'one']);
});

it('an edit saved in the background cannot discard newer text', async () => {
  const { default: Message } = await import('./DocumentCommentMessage');
  const sent: string[] = [];
  const saved = Promise.withResolvers<void>();
  const edit = (busy: boolean) => (
    <Message
      spaceKey={page.spaceKey}
      comment={{
        documentId: 17,
        documentVersion: 1,
        id: 'a',
        parentId: null,
        authorId: 'me',
        authorName: 'Me',
        body: 'First',
        quote: '',
        from: null,
        to: null,
        orphaned: false,
        resolvedAt: null,
        resolvedByName: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        reactions: [],
      }}
      userId="me"
      image={null}
      canEdit
      canReact={false}
      canDelete={false}
      busy={busy}
      onDelete={async () => {}}
      onReact={() => {}}
      onSave={async (text) => {
        sent.push(text);
        await saved.promise;
      }}
    />
  );
  await show(edit(false));
  await act(async () => document.querySelector('button')!.click());
  const field = document.querySelector('textarea')!;
  await typeText(field, ' ');
  await enter(field, { ctrlKey: true });
  assert.deepEqual(sent, []);
  await typeText(field, 'Revised');
  await enter(field, { metaKey: true });
  await show(edit(true));
  await typeText(field, 'Next change');
  await enter(field, { ctrlKey: true });
  await act(async () => saved.resolve());
  assert.equal(document.querySelector('textarea')?.value, 'Next change');
  assert.deepEqual(sent, ['Revised']);
  await show(edit(false));
  await enter(field, { ctrlKey: true });
  assert.deepEqual(sent, ['Revised', 'Next change']);
  assert.equal(document.querySelector('textarea'), null);
});

it('finishing one comment cannot close a newer selection', async () => {
  const { useDocumentEditorPanels } = await import('../../hooks/useDocumentEditorPanels');
  const { SearchParamsContext } =
    await import('next/dist/shared/lib/hooks-client-context.shared-runtime');
  let panels!: ReturnType<typeof useDocumentEditorPanels>;
  function Probe() {
    panels = useDocumentEditorPanels(null);
    return null;
  }
  await show(
    <SearchParamsContext.Provider value={new URLSearchParams()}>
      <Probe />
    </SearchParamsContext.Provider>,
  );
  await act(async () => panels.commentOn({ from: 1, to: 3, quote: 'aa' }));
  const finishFirst = panels.clearSelection;
  const second = { from: 4, to: 6, quote: 'bb' };
  await act(async () => panels.commentOn(second));
  await act(async () => finishFirst());
  assert.equal(panels.commentSelection, second);
  await act(async () => panels.clearSelection());
  assert.equal(panels.commentSelection, null);
});
