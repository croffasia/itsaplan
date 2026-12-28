import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useRef } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let VirtualRows: (typeof import('./VirtualRows'))['VirtualRows'];
let originals: Map<string, PropertyDescriptor | undefined>;

function List({ rows }: { rows: string[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={scrollRef}>
      <VirtualRows
        rows={rows}
        rowKey={(row) => row}
        rowHeight={() => 40}
        pinnedTop={0}
        scrollRef={scrollRef}
        renderRow={(row) => <p>{row}</p>}
      />
    </div>
  );
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    value: 400,
  });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  // Loaded once the document exists: react-virtual picks useLayoutEffect or useEffect by it.
  ({ VirtualRows } = await import('./VirtualRows'));
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('VirtualRows', () => {
  // Not in StrictMode: its second run of the effects finds the scroll area by itself.
  it('shows the rows on the first render, with no later change to the parent', () => {
    act(() => root.render(<List rows={['One', 'Two', 'Three']} />));

    const shown = [...document.querySelectorAll('p')].map((row) => row.textContent);
    assert.deepEqual(shown, ['One', 'Two', 'Three']);
  });
});
