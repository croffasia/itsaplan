import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import { useDocumentChangesNav } from './useDocumentChangesNav';

it('starts Previous at the last change and wraps in both directions', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const { window } = dom;
  const names = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'];
  const originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: window },
    document: { configurable: true, value: window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const container = window.document.getElementById('root')!;
  let nav: ReturnType<typeof useDocumentChangesNav>;
  function Probe() {
    nav = useDocumentChangesNav({ current: container });
    return (
      <div className="md-content">
        <p data-diff="added">First</p>
        <p>Unchanged</p>
        <p data-diff="changed">Middle</p>
        <p data-diff="removed">Last</p>
      </div>
    );
  }

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Probe />));
    const current = () => container.querySelector('[data-diff-current]')?.textContent;
    await act(async () => nav.previous());
    assert.equal(current(), 'Last');
    await act(async () => nav.next());
    assert.equal(current(), 'First');
    await act(async () => nav.previous());
    assert.equal(current(), 'Last');
  } finally {
    await act(async () => root.unmount());
    window.close();
    names.forEach((name, i) => {
      const descriptor = originals[i];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});
