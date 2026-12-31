import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { ShellCtx, type ShellContext } from '@/context/shellContext';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import dashboards from '../../../../../messages/en/dashboards.json';
import common from '../../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'HTMLInputElement',
  'HTMLSelectElement',
  'SVGElement',
  'DocumentFragment',
  'Event',
  'CustomEvent',
  'KeyboardEvent',
  'MouseEvent',
  'FocusEvent',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let saved: WidgetConfig[];

async function render(config: WidgetConfig) {
  const { default: BurnupWidgetSettings } = await import('./BurnupWidgetSettings');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ dashboards, common }} timeZone="UTC">
          <ShellCtx.Provider value={{ project: null } as unknown as ShellContext}>
            <BurnupWidgetSettings config={config} onConfigChange={(c) => saved.push(c)} />
          </ShellCtx.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

// The triggers are, in order: issues, period, rate window, forecast shape.
async function open(index: number): Promise<HTMLElement[]> {
  const trigger = document.querySelectorAll<HTMLElement>('[role="combobox"]')[index];
  await act(async () => {
    trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

async function choose(option: HTMLElement) {
  await act(async () => {
    option.focus();
    option.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://app.test/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.assign(window.Element.prototype, {
    scrollIntoView() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  });
  class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.assign(window, {
    ResizeObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
    __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' },
  });
  for (const key of replacedGlobals) {
    const value = key === 'window' ? window : window[key as keyof typeof window];
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  client = new QueryClient();
  saved = [];
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const [key, original] of originals) {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('BurnupWidgetSettings', () => {
  it('offers the rate windows a 30-day period holds', async () => {
    await render({ days: 30, forecastWeeks: 8 });
    const options = await open(2);
    assert.deepEqual(
      options.map((o) => o.textContent),
      ['Rate over 2 weeks', 'Rate over 4 weeks'],
    );
  });

  it('saves the rate window it shows when the period changes', async () => {
    await render({ days: 30, forecastWeeks: 8 });
    const ninety = (await open(1)).find((o) => o.textContent === 'Last 90 days');
    assert.ok(ninety);
    await choose(ninety);
    assert.deepEqual(saved, [{ days: 90, forecastWeeks: 4 }]);
  });
});
