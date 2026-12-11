import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { NoteCanvas } from '@/lib/api/endpoints/noteBoards';
import { newSticker } from '../utils/noteCanvas';
import { useCanvasAutosave } from './useCanvasAutosave';

it('persists removing a sticker while its creation is saving, even when leaving the board', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const client = new QueryClient();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const writes: number[] = [];
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (_url: string, init: RequestInit) => {
      const { canvas }: { canvas: NoteCanvas } = JSON.parse(String(init.body));
      if (canvas.nodes.length) {
        started.resolve();
        await release.promise;
      }
      writes.push(canvas.nodes.length);
      return Response.json({ id: 1, canvas });
    },
  };
  const descriptors = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }

  const sticker = newSticker({ x: 0, y: 0 });
  function Board({ added }: { added: boolean }) {
    useCanvasAutosave('TEST', 1, added ? [sticker] : [], [], true);
    return null;
  }

  const root = createRoot(document.getElementById('root')!);
  const render = (added: boolean) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Board added={added} />
        </QueryClientProvider>,
      );
    });
  try {
    await render(false);
    await render(true);
    await act(async () => started.promise);
    await render(false);
    await act(async () => root.render(null));
    release.resolve();
    while (client.isMutating()) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(writes, [1, 0]);
  } finally {
    release.resolve();
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    for (const key of Object.keys(globals)) {
      const descriptor = descriptors.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
