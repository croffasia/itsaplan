import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { ShellContext } from '@/context/shellContext';
import ShellProvider from '@/context/ShellProvider';
import { useHeaderSlot } from '@/hooks/useHeaderSlot';
import ShellHeaderCrumbs from './ShellHeaderCrumbs';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

// The header as the Shell lays it out: the slot, then the page's label while no page holds it.
function Harness({ crumbs }: { crumbs: boolean }) {
  const header = useHeaderSlot();
  const shell = { header: { slot: header.slot, claim: header.claim } } as unknown as ShellContext;
  return (
    <ShellProvider value={shell}>
      <header>
        <span ref={header.setSlot} className="contents" />
        {!header.claimed && <span>Workflows</span>}
      </header>
      <main>
        {crumbs && (
          <ShellHeaderCrumbs>
            <nav>Workflows › Growth › Website › Publish</nav>
          </ShellHeaderCrumbs>
        )}
      </main>
    </ShellProvider>
  );
}

const render = (crumbs: boolean) => act(async () => root.render(<Harness crumbs={crumbs} />));
const headerText = () => document.querySelector('header')?.textContent;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  for (const name of replacedGlobals) {
    if (name in dom.window)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('ShellHeaderCrumbs', () => {
  it("puts a page's breadcrumb in the header in place of its label while the page shows it", async () => {
    await render(false);
    assert.equal(headerText(), 'Workflows');

    await render(true);
    assert.equal(headerText(), 'Workflows › Growth › Website › Publish');
    assert.equal(document.querySelector('main')?.textContent, '');

    await render(false);
    assert.equal(headerText(), 'Workflows');
  });
});
