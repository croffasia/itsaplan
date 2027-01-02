import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { leaveField } from '../../utils/leaveField';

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

const field = () => document.querySelector('input');

// Types into the text inside the issue dialog, which leaves a field on every Escape.
async function typeInDialog(text: string) {
  const saved: string[] = [];
  const { default: IssueChecklistEditableText } = await import('./IssueChecklistEditableText');
  await act(async () =>
    root.render(
      <div
        onKeyDown={(e) => {
          if (e.key === 'Escape') leaveField(e.target as HTMLElement, e.nativeEvent);
        }}
      >
        <IssueChecklistEditableText
          value="Write the post"
          maxLength={100}
          readOnly={false}
          onCommit={(next) => saved.push(next)}
        />
      </div>,
    ),
  );
  const type = async () => {
    await act(async () => document.querySelector('button')!.click());
    await act(async () => {
      field()!.focus();
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
        field()!,
        text,
      );
      field()!.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
  };
  await type();
  return { saved, type };
}

const press = (key: string) =>
  act(async () => {
    field()!.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });

describe('IssueChecklistEditableText', () => {
  it('puts the original back on Escape and saves the next edit', async () => {
    const { saved, type } = await typeInDialog('Write the post twice');
    await press('Escape');
    assert.equal(field(), null);
    assert.equal(document.body.textContent, 'Write the post');
    assert.deepEqual(saved, []);

    await type();
    await press('Enter');
    assert.deepEqual(saved, ['Write the post twice']);
  });

  it('saves what was typed when the field is left', async () => {
    const { saved } = await typeInDialog('Write the post twice');
    await act(async () => field()!.blur());
    assert.deepEqual(saved, ['Write the post twice']);
  });

  it('lays out the text by its own script when read, clicked and edited', async () => {
    await typeInDialog('اكتب المنشور');
    assert.equal(field()!.getAttribute('dir'), 'auto');
    await press('Escape');
    const button = document.querySelector('button')!;
    assert.equal(button.getAttribute('dir'), 'auto');
    assert.ok(button.classList.contains('text-start'), button.className);
    const { default: IssueChecklistEditableText } = await import('./IssueChecklistEditableText');
    await act(async () =>
      root.render(
        <IssueChecklistEditableText value="اكتب" maxLength={100} readOnly onCommit={() => {}} />,
      ),
    );
    assert.equal(document.querySelector('span')!.getAttribute('dir'), 'auto');
  });
});
