import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import messages from '../../../../messages/en/issue.json';
import type { EstimateKind } from './EstimatePill';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'Event',
  'CustomEvent',
  'FocusEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

async function openField(kind: EstimateKind, value: number | null = null) {
  const saved: (number | null)[] = [];
  const invalid: boolean[] = [];
  const { default: EstimatePill } = await import('./EstimatePill');
  const render = (current: number | null) =>
    act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" messages={{ issue: messages }} timeZone="UTC">
          <EstimatePill
            kind={kind}
            value={current}
            onChange={(next) => saved.push(next)}
            onInvalidChange={(next) => invalid.push(next)}
          />
        </NextIntlClientProvider>,
      ),
    );
  await render(value);
  await act(async () => document.querySelector<HTMLElement>('[data-pill]')!.click());
  return { saved, invalid, render };
}

const field = () => document.querySelector<HTMLInputElement>('input');

async function type(text: string) {
  const setValue = Object.getOwnPropertyDescriptor(
    dom.window.HTMLInputElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setValue.call(field()!, text);
    field()!.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function press(key: string) {
  const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  await act(async () => {
    field()!.dispatchEvent(event);
  });
  return event;
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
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

describe('EstimatePill', () => {
  it('saves days as hours and shows the hours while typing', async () => {
    const { saved } = await openField('time');
    await type('10d');
    assert.match(document.body.textContent!, /= 80h/);
    await press('Enter');
    assert.deepEqual(saved, [4800]);
    assert.equal(field(), null);
  });

  it('keeps text it cannot read in the field instead of dropping it', async () => {
    const { saved, invalid } = await openField('time');
    await type('10 days');
    await press('Enter');
    assert.equal(field()!.value, '10 days');
    assert.equal(field()!.getAttribute('aria-invalid'), 'true');

    await act(async () => field()!.blur());
    assert.equal(field()!.value, '10 days');
    assert.deepEqual(saved, []);
    assert.equal(invalid.at(-1), true);

    await type('10d');
    assert.equal(invalid.at(-1), false);
  });

  it('keeps Enter from the dialog around it', async () => {
    let reached = 0;
    document.addEventListener('keydown', () => reached++);
    await openField('time');
    await type('10d');
    await press('Enter');
    assert.equal(reached, 0);
  });

  it('leaves a value changed meanwhile alone when the text was not touched', async () => {
    const { saved, render } = await openField('time', 90);
    await render(600);
    await act(async () => field()!.blur());
    assert.deepEqual(saved, []);
  });

  it('clears the estimate when the field is emptied', async () => {
    const { saved } = await openField('time', 90);
    await type('');
    await press('Enter');
    assert.deepEqual(saved, [null]);
  });

  it('keeps more than 100 points in the field with an error', async () => {
    const { saved } = await openField('points', 3);
    await type('150');
    await press('Enter');
    assert.match(document.body.textContent!, /Enter a number from 0 to 100/);
    assert.deepEqual(saved, []);
  });

  it('closes on a larger estimate that was there before', async () => {
    const { saved } = await openField('points', 150);
    await press('Enter');
    assert.equal(field(), null);
    assert.deepEqual(saved, []);
  });

  it('leaves on Escape without saving', async () => {
    const { saved } = await openField('points', 3);
    await type('5');
    await press('Escape');
    assert.equal(field(), null);
    assert.deepEqual(saved, []);
  });
});
