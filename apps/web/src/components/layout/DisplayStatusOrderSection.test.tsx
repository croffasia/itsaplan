import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Column } from '@/lib/api/endpoints/columns';
import display from '../../../messages/en/display.json';
import DisplayStatusOrderSection from './DisplayStatusOrderSection';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const columns = [
  { id: 1, name: 'Backlog', stateType: 'backlog', color: '#111', position: 0 },
  { id: 2, name: 'Todo', stateType: 'unstarted', color: '#222', position: 1 },
  { id: 3, name: 'In Progress', stateType: 'started', color: '#333', position: 2 },
  { id: 4, name: 'Done', stateType: 'completed', color: '#444', position: 3 },
] as Column[];

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    Element: { configurable: true, value: dom.window.Element },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const { createRoot } = await import('react-dom/client');
  const el = document.querySelector('#root');
  assert.ok(el);
  root = createRoot(el);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function render(statusOrder: number[], onChange: (next: number[]) => void = () => {}) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ display }} timeZone="UTC" onError={() => {}}>
        <DisplayStatusOrderSection
          columns={columns}
          statusOrder={statusOrder}
          onChange={onChange}
        />
      </NextIntlClientProvider>,
    ),
  );
}

function rowNames() {
  return [...document.querySelectorAll('[aria-roledescription="sortable"]')].map(
    (el) => el.textContent?.trim() ?? '',
  );
}

describe('DisplayStatusOrderSection', () => {
  it('shows the default order with the drag hint and no reset button', () => {
    render([]);
    assert.deepEqual(rowNames(), ['Backlog', 'Todo', 'In Progress', 'Done']);
    assert.ok(document.body.textContent?.includes(display.rows.dragToReorder));
    assert.equal(document.querySelector('button'), null);
  });

  it('shows custom order with deleted ids ignored, new states appended, and a reset button', () => {
    const changes: number[][] = [];
    render([3, 99, 2], (next) => changes.push(next));
    assert.deepEqual(rowNames(), ['In Progress', 'Todo', 'Backlog', 'Done']);

    const reset = document.querySelector('button');
    assert.ok(reset);
    assert.equal(reset.textContent, display.rows.resetOrder);
    act(() => reset.click());
    assert.deepEqual(changes, [[]]);
  });
});
