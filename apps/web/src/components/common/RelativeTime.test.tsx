import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { formatDateTime } from '@/utils/dates';

const windowGlobals = [
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'Event',
  'CustomEvent',
  'getComputedStyle',
] as const;

const replacedGlobals = [...windowGlobals, 'window', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT'];

const value = new Date(Date.now() - 3 * 3_600_000).toISOString();

let dom: JSDOM;
let root: Root;
let RelativeTime: typeof import('./RelativeTime').default;
let RelativeTimeProvider: typeof import('@/context/relativeTimeContext').RelativeTimeProvider;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  for (const name of windowGlobals) {
    Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    // jsdom has none, and the tooltip measures its trigger with one.
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  // Radix decides on import whether there is a document to render the tooltip in.
  RelativeTime = (await import('./RelativeTime')).default;
  ({ RelativeTimeProvider } = await import('@/context/relativeTimeContext'));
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

function render(node: ReactNode): HTMLTimeElement {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{}}>
        <RelativeTimeProvider>{node}</RelativeTimeProvider>
      </NextIntlClientProvider>,
    ),
  );
  return document.querySelector('time')!;
}

describe('RelativeTime', () => {
  it('shows the relative time and marks up the exact one', () => {
    const time = render(<RelativeTime value={value} className="shrink-0" />);

    assert.equal(time.textContent, '3 hours ago');
    assert.equal(time.dateTime, value);
    assert.equal(time.className, 'shrink-0');
  });

  it('shows the exact date and time in the tooltip', async () => {
    const time = render(<RelativeTime value={value} />);
    assert.equal(document.querySelector('[role=tooltip]'), null);

    await act(async () => {
      time.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true }));
    });

    assert.equal(document.querySelector('[role=tooltip]')?.textContent, formatDateTime(value));
  });

  it('keeps the tooltip on a text of its own', () => {
    const time = render(<RelativeTime value={value}>Just now</RelativeTime>);

    assert.equal(time.textContent, 'Just now');
    assert.equal(time.dataset.slot, 'tooltip-trigger');
  });
});
