import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { Editor } from '@tiptap/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { ProjectDocument } from '@/lib/api/endpoints/documents';
import { sendableSteps } from 'prosemirror-collab';
import { qk } from '@/services/queryKeys';
import { documentEditorExtensions } from '../components/DocumentMarkdownEditor';

type UseDocumentCollaboration =
  (typeof import('./useDocumentCollaboration'))['useDocumentCollaboration'];

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'HTMLElement',
  'requestAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let editor: Editor;
let queryClient: QueryClient;
let useDocumentCollaboration: UseDocumentCollaboration;
let originalFetch: typeof fetch;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let sessionText: string;
let sessionBody: BodyInit | null | undefined;
let sessionRejected: boolean;
let collaboration: ReturnType<UseDocumentCollaboration>;

function projectDocument(version: number, content: string): ProjectDocument {
  return {
    id: 42,
    workspaceId: 1,
    teamId: null,
    projectId: 7,
    parentId: null,
    title: 'Runbook',
    content,
    contentJson: null,
    icon: null,
    cover: null,
    coverPosition: 50,
    metadata: {},
    fullWidth: false,
    isPrivate: false,
    visibility: 'public',
    memberIds: [],
    isLocked: false,
    isPinned: false,
    pinPosition: null,
    isFavorite: false,
    archivedAt: null,
    archivedByUserId: null,
    position: 0,
    version,
    ownerUserId: 'user-1',
    createdByUserId: 'user-1',
    updatedByUserId: 'user-1',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    shareToken: null,
    shareExpiresAt: null,
    shareIncludeChildren: false,
    shareIncludeIssues: false,
    hasSubpages: false,
    accessFromParent: false,
  };
}

function Probe({ document }: { document: ProjectDocument }) {
  collaboration = useDocumentCollaboration({
    editor,
    spaceKey: 'SEKTA',
    document,
    userId: 'user-1',
    enabled: true,
    onSaved: () => undefined,
  });
  return null;
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div><div id="editor"></div>', {
    url: 'https://plan.example.test',
  });
  dom.window.__ITSAPLAN_ENV__ = {
    apiUrl: 'https://api.example.test',
    privacyUrl: '',
    termsUrl: '',
  };
  dom.window.Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    NodeFilter: { configurable: true, value: dom.window.NodeFilter },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    requestAnimationFrame: {
      configurable: true,
      value: (callback: FrameRequestCallback) => setTimeout(callback, 0),
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });

  ({ useDocumentCollaboration } = await import('./useDocumentCollaboration'));
  originalFetch = globalThis.fetch;
  sessionText = 'Saved';
  sessionBody = undefined;
  sessionRejected = false;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/session')) {
      if (sessionRejected) {
        return Response.json(
          { error: 'contentJson contains an unsupported node.' },
          { status: 400 },
        );
      }
      sessionBody = init?.body;
      return Response.json({
        documentId: 42,
        epoch: 'e1',
        version: 0,
        contentJson: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: sessionText }] }],
        },
      });
    }
    return Response.json({
      epoch: 'e1',
      version: 0,
      steps: [],
      hasMore: false,
      documentVersion: 2,
    });
  }) as typeof fetch;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  editor = new Editor({
    element: document.querySelector('#editor') as HTMLElement,
    extensions: documentEditorExtensions({
      placeholder: '',
      codeBlockLabel: 'Code',
      tableLabel: 'Table',
    }),
    content: 'Old requirement',
  });

  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  act(() => root.unmount());
  editor.destroy();
  queryClient.clear();
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const recoveryKey = 'document-steps:user-1:SEKTA:42';

function storedRecovery(text = '!') {
  const base = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { blockId: 'saved' },
        content: [{ type: 'text', text: 'Saved' }],
      },
    ],
  };
  const step = {
    stepType: 'replace',
    from: 6,
    to: 6,
    slice: { content: [{ type: 'text', text }] },
  };
  window.sessionStorage.setItem(
    recoveryKey,
    JSON.stringify({ epoch: 'e1', version: 0, clientId: 'restored-client', base, steps: [step] }),
  );
  return step;
}

type SavedStep = { clientId: string; step: Record<string, unknown> };

function stepServer(existing: SavedStep[] = [], gate = Promise.resolve(), content = 'Saved!') {
  const fallback = globalThis.fetch;
  const accepted = [...existing];
  const writes: { clientId: string; steps: Record<string, unknown>[] }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/steps')) {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as (typeof writes)[number];
        writes.push(body);
        await gate;
        accepted.push(...body.steps.map((step) => ({ step, clientId: body.clientId })));
        return Response.json({
          version: 3,
          title: 'Runbook',
          updatedAt: '2026-09-02T00:00:00.000Z',
          updatedByUserId: 'user-1',
        });
      }
      const version = Number(url.searchParams.get('version') ?? 0);
      return Response.json({
        epoch: 'e1',
        version: accepted.length,
        steps: accepted.slice(version),
        hasMore: false,
        documentVersion: accepted.length ? 3 : 2,
      });
    }
    if (url.pathname.endsWith('/documents/42')) return Response.json(projectDocument(3, content));
    return fallback(input, init);
  }) as typeof fetch;
  return writes;
}

async function mountDocument() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe document={projectDocument(2, 'Saved')} />
      </QueryClientProvider>,
    );
  });
}

describe('useDocumentCollaboration', () => {
  it('opens the session from the api copy, not from the editor body', async () => {
    sessionText = 'New requirement';
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe document={projectDocument(2, 'New requirement')} />
        </QueryClientProvider>,
      );
    });

    assert.equal(sessionBody, undefined);
    assert.equal(editor.getText(), 'New requirement');
    assert.equal(collaboration.openFailed, false);
  });

  it('reports a session the api refused to open', async () => {
    sessionRejected = true;
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe document={projectDocument(2, 'New requirement')} />
        </QueryClientProvider>,
      );
    });

    assert.equal(collaboration.ready, false);
    assert.equal(collaboration.openFailed, true);
  });

  it('offers the stored changes for export when one of them no longer applies', async () => {
    window.sessionStorage.setItem(
      'document-steps:user-1:SEKTA:42',
      JSON.stringify({
        epoch: 'e1',
        version: 0,
        clientId: 'client-1',
        base: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              attrs: { blockId: 'saved' },
              content: [{ type: 'text', text: 'Saved' }],
            },
          ],
        },
        steps: [
          {
            stepType: 'replace',
            from: 6,
            to: 6,
            slice: { content: [{ type: 'text', text: '!' }] },
          },
          {
            stepType: 'replaceAround',
            from: 20,
            to: 22,
            gapFrom: 21,
            gapTo: 21,
            insert: 1,
            slice: { content: [{ type: 'paragraph' }] },
            structure: true,
          },
        ],
      }),
    );
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe document={projectDocument(2, 'Saved')} />
        </QueryClientProvider>,
      );
    });

    assert.equal(collaboration.recoveryConflict, true);
    assert.equal(collaboration.status, 'conflict');
    assert.equal(editor.getText(), 'Saved!');
  });
  it('keeps a restored client read-only until its old steps are acknowledged', async () => {
    storedRecovery();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writes = stepServer([], gate);
    await mountDocument();
    assert.equal(collaboration.ready, false);
    assert.equal(writes[0].clientId, 'restored-client');
    assert.ok(window.sessionStorage.getItem(recoveryKey));
    await act(async () => {
      release();
      await collaboration.flush();
    });
    assert.equal(collaboration.ready, true);
    assert.equal(editor.getText(), 'Saved!');
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '?');
    });
    assert.notEqual(sendableSteps(editor.state)?.clientID, 'restored-client');
  });

  it('reconciles an accepted batch without resending it and includes the source tabs later steps', async () => {
    const step = storedRecovery();
    const later = {
      stepType: 'replace',
      from: 7,
      to: 7,
      slice: { content: [{ type: 'text', text: 'A' }] },
    };
    const writes = stepServer(
      [
        { clientId: 'restored-client', step },
        { clientId: 'restored-client', step: later },
      ],
      Promise.resolve(),
      'Saved!A',
    );
    await mountDocument();
    assert.equal(collaboration.ready, true);
    assert.equal(editor.getText(), 'Saved!A');
    assert.equal(writes.length, 0);
    assert.equal(window.sessionStorage.getItem(recoveryKey), null);
    assert.equal(editor.commands.undo(), false);
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, 'B');
    });
    assert.notEqual(sendableSteps(editor.state)?.clientID, 'restored-client');
  });

  it('starts autosave before continuous typing pauses', async () => {
    const writes = stepServer();
    await mountDocument();

    for (let edit = 0; edit < 20; edit++) {
      await act(async () => {
        editor.commands.insertContentAt(editor.state.doc.content.size - 1, 'x');
        await new Promise((resolve) => setTimeout(resolve, 90));
      });
    }

    assert.ok(writes.length > 0, 'a save starts without waiting for a pause');
    assert.ok(writes[0].steps.length < 20, 'typing continues after the first batch');
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(sendableSteps(editor.state), null);
  });

  it('keeps saving while the user types during every save, without reading each batch back', async () => {
    const writes = stepServer();
    const server = globalThis.fetch;
    const requests: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/steps')) {
        requests.push(init?.method ?? 'GET');
        if (init?.method === 'POST' && writes.length < 6)
          editor.commands.insertContentAt(editor.state.doc.content.size - 1, 'x');
      }
      return server(input, init);
    }) as typeof fetch;
    await mountDocument();
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '!');
    });
    requests.length = 0;
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(collaboration.status, 'saved');
    assert.equal(sendableSteps(editor.state), null);
    assert.equal(writes.length, 7);
    assert.deepEqual(requests, ['GET', ...Array(7).fill('POST')]);
  });

  it('retries a save the server failed instead of showing an error at once', async () => {
    const writes = stepServer();
    const server = globalThis.fetch;
    let failures = 1;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).endsWith('/steps') && failures-- > 0)
        return Response.json({ error: 'Unavailable' }, { status: 503 });
      return server(input, init);
    }) as typeof fetch;
    await mountDocument();
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '!');
    });
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(collaboration.status, 'saving');
    assert.equal(writes.length, 0);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.equal(collaboration.status, 'saved');
    assert.equal(sendableSteps(editor.state), null);
    assert.equal(writes.length, 1);
    assert.deepEqual(
      (({ version, content, updatedAt }) => ({ version, content, updatedAt }))(
        queryClient.getQueryData<ProjectDocument>(qk.document('SEKTA', 42))!,
      ),
      { version: 3, content: 'Saved!', updatedAt: '2026-09-02T00:00:00.000Z' },
    );
  });

  it('keeps the error shown while the user types until a save goes through', async () => {
    const writes = stepServer();
    const server = globalThis.fetch;
    let failures = 1;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).endsWith('/steps') && failures-- > 0)
        return Response.json({ error: 'Invalid step' }, { status: 400 });
      return server(input, init);
    }) as typeof fetch;
    await mountDocument();
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '!');
    });
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(collaboration.status, 'error');
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '?');
    });
    assert.equal(collaboration.status, 'error');
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(collaboration.status, 'saved');
    assert.equal(writes.length, 1);
  });

  it('clears the error once a save goes through, while the user keeps typing', async () => {
    const writes = stepServer();
    const server = globalThis.fetch;
    let posts = 0;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let reached!: () => void;
    const holding = new Promise<void>((resolve) => (reached = resolve));
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).endsWith('/steps')) {
        posts++;
        if (posts === 1) return Response.json({ error: 'Invalid step' }, { status: 400 });
        if (posts === 2) editor.commands.insertContentAt(editor.state.doc.content.size - 1, '#');
        if (posts === 3) {
          reached();
          await held;
        }
      }
      return server(input, init);
    }) as typeof fetch;
    await mountDocument();
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '!');
    });
    await act(async () => {
      await collaboration.flush();
    });
    assert.equal(collaboration.status, 'error');
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, '?');
    });
    let flushed!: Promise<unknown>;
    await act(async () => {
      flushed = collaboration.flush();
      await holding;
    });
    assert.equal(collaboration.status, 'saving');
    release();
    await act(async () => {
      await flushed;
    });
    assert.equal(collaboration.status, 'saved');
    assert.equal(writes.length, 2);
  });

  it('keeps divergent legacy recovery for export instead of acknowledging another tabs text', async () => {
    storedRecovery('B');
    const step = {
      stepType: 'replace',
      from: 6,
      to: 6,
      slice: { content: [{ type: 'text', text: 'A' }] },
    };
    const writes = stepServer([{ clientId: 'restored-client', step }], Promise.resolve(), 'SavedA');
    await mountDocument();
    assert.equal(collaboration.ready, false);
    assert.equal(collaboration.recoveryConflict, true);
    assert.equal(collaboration.status, 'conflict');
    assert.equal(editor.getText(), 'SavedB');
    assert.equal(writes.length, 0);
    assert.ok(window.sessionStorage.getItem(recoveryKey));
    assert.equal(sendableSteps(editor.state)?.steps.length, 1);
  });
});
