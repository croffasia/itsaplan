import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ChartSpec } from '@/utils/chartSpec';
import common from '../../../../messages/en/common.json';

const windowGlobals = [
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const replacedGlobals = [...windowGlobals, 'window', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT'];

let dom: JSDOM;
let root: Root;
let ChartBlock: typeof import('./ChartBlock').default;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  // jsdom lays nothing out, and the chart is drawn only in a box of real size.
  const box = { width: 400, height: 220, top: 0, left: 0, right: 400, bottom: 220, x: 0, y: 0 };
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  // Labels are drawn once the entry animation ends; reduced motion skips it.
  dom.window.matchMedia = ((media: string) => ({
    matches: media.includes('reduce'),
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof dom.window.matchMedia;
  for (const name of windowGlobals) {
    Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    ResizeObserver: {
      configurable: true,
      value: class {
        callback: ResizeObserverCallback;
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback;
        }
        observe() {
          this.callback(
            [{ contentRect: box } as unknown as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          );
        }
        unobserve() {}
        disconnect() {}
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  ChartBlock = (await import('./ChartBlock')).default;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  act(() => root.unmount());
  // Timers set before the unmount run while `window` still exists.
  await new Promise((resolve) => setTimeout(resolve, 50));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function labels(spec: ChartSpec) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
        <ChartBlock spec={spec} source={JSON.stringify(spec)} />
      </NextIntlClientProvider>,
    ),
  );
  return [...document.querySelectorAll('.recharts-label-list text')].map((t) => t.textContent);
}

it('writes the y value next to each scatter point when showValues is on', () => {
  const spec: ChartSpec = {
    type: 'scatter',
    x: 'size',
    series: [{ key: 'hours' }],
    data: [
      { size: 1, hours: 7 },
      { size: 3, hours: 19 },
    ],
  };
  assert.deepEqual(labels(spec), []);
  assert.deepEqual(labels({ ...spec, showValues: true }), ['7', '19']);
});
