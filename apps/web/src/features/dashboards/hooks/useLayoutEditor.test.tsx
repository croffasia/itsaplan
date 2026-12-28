import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { DashboardLayout } from '@/utils/dashboardWidgets';
import { useLayoutEditor, type LayoutEditor } from './useLayoutEditor';

it('keeps text written while saving a dashboard until the next save', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const names = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'];
  const originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  let saved: DashboardLayout = [{ id: 't', type: 'text', x: 0, y: 0, w: 4, h: 4 }];
  let editor!: LayoutEditor;
  let finish!: () => void;
  function Harness() {
    editor = useLayoutEditor('8', saved, async (layout) => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      saved = layout;
    });
    return null;
  }

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  try {
    act(() => root.render(<Harness />));
    act(() => editor.updateWidget('t', { config: { text: 'First' } }));
    act(() => void editor.save());
    act(() => editor.updateWidget('t', { config: { text: 'Next' } }));
    await act(async () => finish());

    assert.equal(saved[0].config?.text, 'First');
    assert.equal(editor.layout[0].config?.text, 'Next');
    assert.equal(editor.dirty, true);

    act(() => void editor.save());
    await act(async () => finish());
    assert.equal(saved[0].config?.text, 'Next');
    assert.equal(editor.dirty, false);
  } finally {
    act(() => root.unmount());
    dom.window.close();
    names.forEach((name, i) => {
      const descriptor = originals[i];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});
