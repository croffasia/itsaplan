import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../messages/en/common.json';
import type { FilterSection } from './FilterMenu';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'MouseEvent',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let address: string;

const section = (key: string, selected: string[]): FilterSection => ({
  key,
  label: key,
  options: selected.map((value) => ({ value, label: value })),
  selected,
});

// A list that keeps its filter in the address, as the initiatives list does: each write
// starts from the address it rendered with.
async function render() {
  const { default: FilterChips } = await import('./FilterChips');
  function List() {
    const [search, setSearch] = useState('status=active&owner=u1');
    address = search;
    const params = new URLSearchParams(search);
    const write = (next: URLSearchParams) => setSearch(next.toString());
    return (
      <FilterChips
        sections={[...params].map(([key, value]) => section(key, [value]))}
        onChange={(key, selected) => {
          const next = new URLSearchParams(params);
          if (selected.length > 0) next.set(key, selected.join(','));
          else next.delete(key);
          write(next);
        }}
        onClear={() => write(new URLSearchParams())}
      />
    );
  }
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
        <List />
      </NextIntlClientProvider>,
    ),
  );
}

async function clickClear() {
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === common.clearFilters,
  );
  assert.ok(button);
  await act(async () => button.click());
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('FilterChips', () => {
  it('clears every filter at once through onClear', async () => {
    await render();
    await clickClear();
    assert.equal(address, '');
    assert.equal(document.body.textContent?.includes(common.shownFilters), false);
  });
});
