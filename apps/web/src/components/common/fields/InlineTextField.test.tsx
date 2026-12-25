import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../messages/en/common.json';
import messages from '../../../../messages/en/issue.json';
import type { TextFieldType } from '@/utils/fieldText';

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

async function openField(fieldType: TextFieldType, value: string | number | null = null) {
  const saved: (string | number | null)[] = [];
  const invalid: boolean[] = [];
  const { default: InlineTextField } = await import('./InlineTextField');
  const render = (current: string | number | null) =>
    act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" messages={{ issue: messages, common }} timeZone="UTC">
          <InlineTextField
            fieldType={fieldType}
            name="Field"
            value={current}
            onSave={(next) => saved.push(next)}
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

describe('InlineTextField', () => {
  it('saves what was typed when the field is left', async () => {
    const { saved } = await openField('text');
    await type('some text');
    await act(async () => field()!.blur());
    assert.deepEqual(saved, ['some text']);
    assert.equal(field(), null);
  });

  it('keeps a decimal as it is typed', async () => {
    const { saved } = await openField('number');
    for (const text of ['1', '1.0', '1.05']) await type(text);
    assert.equal(field()!.value, '1.05');
    await press('Enter');
    assert.deepEqual(saved, [1.05]);
  });

  it('keeps a broken link in the field and says what is expected', async () => {
    const { saved, invalid } = await openField('url');
    await type('not a link');
    await act(async () => field()!.blur());
    assert.equal(field()!.value, 'not a link');
    assert.match(document.body.textContent!, /https:\/\/example\.com/);
    assert.deepEqual(saved, []);
    assert.equal(invalid.at(-1), true);

    await type('example.com');
    await press('Enter');
    assert.deepEqual(saved, ['https://example.com']);
    assert.equal(invalid.at(-1), false);
  });

  it('does not erase the number when the browser cannot read the text', async () => {
    const { saved } = await openField('number', 5);
    await type('');
    Object.defineProperty(field()!, 'validity', { value: { badInput: true } });
    await press('Enter');
    assert.deepEqual(saved, []);
    assert.equal(field()!.getAttribute('aria-invalid'), 'true');
  });

  it('leaves on Escape without saving', async () => {
    const { saved } = await openField('text', 'old');
    await type('new');
    await press('Escape');
    assert.equal(field(), null);
    assert.deepEqual(saved, []);
  });

  it('leaves a value changed meanwhile alone when the text was not touched', async () => {
    const { saved, render } = await openField('text', 'old');
    await render('changed by a colleague');
    await act(async () => field()!.blur());
    assert.deepEqual(saved, []);
  });

  it('stops blocking the form once it is taken off it', async () => {
    const { invalid } = await openField('url');
    await type('not a link');
    await press('Enter');
    assert.equal(invalid.at(-1), true);
    await act(async () => root.render(null));
    assert.equal(invalid.at(-1), false);
  });
});
