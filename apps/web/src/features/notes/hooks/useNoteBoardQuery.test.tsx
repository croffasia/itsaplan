import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNodesState } from '@xyflow/react';
import { JSDOM } from 'jsdom';
import type { NoteCanvas } from '@/lib/api/endpoints/noteBoards';
import { useNoteBoardQuery } from '@/services/noteBoards.service';
import { qk } from '@/services/queryKeys';
import { newSticker, toCanvas, toFlowNodes } from '../utils/noteCanvas';
import { useCanvasAutosave } from './useCanvasAutosave';

for (const scenario of ['another editor', 'a pending save']) {
  it(`keeps changes from ${scenario} when reopening a cached board`, async () => {
    const dom = new JSDOM('<div id="root"></div>');
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } });
    const key = qk.noteBoard('TEST', 1);
    let canvas: NoteCanvas = { nodes: [], edges: [] };
    client.setQueryData(key, { id: 1, canvas });
    const loaded = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const first = newSticker({ x: 0, y: 0 });
    const globals = {
      window: dom.window,
      document: dom.window.document,
      IS_REACT_ACT_ENVIRONMENT: true,
      fetch: async (_url: string, init: RequestInit) => {
        if (init.method === 'PATCH') {
          await release.promise;
          canvas = JSON.parse(String(init.body)).canvas;
        } else {
          if (scenario === 'another editor') await release.promise;
          loaded.resolve();
        }
        return Response.json({ id: 1, canvas });
      },
    };
    const descriptors = new Map(
      Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
    );
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, { configurable: true, value });
    }

    let add!: (sticker: typeof first) => void;
    function Canvas({ initial }: { initial: NoteCanvas }) {
      const [nodes, setNodes] = useNodesState(toFlowNodes(initial));
      add = (sticker) => setNodes((prev) => [...prev, sticker]);
      useCanvasAutosave('TEST', 1, nodes, [], true);
      return <span>{nodes.length}</span>;
    }

    function Page() {
      const { data } = useNoteBoardQuery('TEST', 1);
      return data ? <Canvas initial={data.canvas} /> : null;
    }

    const root = createRoot(document.getElementById('root')!);
    const render = (page: React.ReactNode) =>
      act(async () => {
        root.render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
      });
    try {
      if (scenario === 'another editor') {
        canvas = toCanvas([first], []);
      } else {
        await render(<Canvas initial={canvas} />);
        act(() => add(first));
        await render(null);
        assert.equal(client.isMutating(), 1);
      }
      await render(<Page />);
      await act(async () => {
        release.resolve();
        while (client.isMutating()) await new Promise((resolve) => setTimeout(resolve, 5));
      });
      await act(async () => {
        await loaded.promise;
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
      assert.equal(document.querySelector('span')?.textContent, '1');
      const second = newSticker({ x: 100, y: 100 });
      act(() => add(second));
      await render(null);
      while (client.isMutating()) await new Promise((resolve) => setTimeout(resolve, 5));
      assert.deepEqual(
        canvas.nodes.map((n) => n.id),
        [first.id, second.id],
      );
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
}
