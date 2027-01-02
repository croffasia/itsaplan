import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import issue from '../../../../../messages/en/issue.json';

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://planner.test',
    pretendToBeVisual: true,
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const field = () => document.querySelector('textarea')!;

async function editTitle(text: string) {
  const saved: string[] = [];
  const { default: IssueTitleField } = await import('./IssueTitleField');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ issue }} timeZone="UTC">
        <IssueTitleField title="Write the post" onSave={(next) => saved.push(next)} />
      </NextIntlClientProvider>,
    ),
  );
  await act(async () => {
    field().focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
      field(),
      text,
    );
    field().dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await act(async () => field().blur());
  return saved;
}

describe('IssueTitleField', () => {
  it('shows the saved title again when the field is left empty', async () => {
    const saved = await editTitle('   ');
    assert.deepEqual(saved, []);
    assert.equal(field().value, 'Write the post');
  });

  it('saves a new title with its spaces collapsed', async () => {
    const saved = await editTitle('  Write the\npost twice ');
    assert.deepEqual(saved, ['Write the post twice']);
  });
});
