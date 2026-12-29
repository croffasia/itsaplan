import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { WorklogInput } from '@/lib/api/endpoints/worklogs';
import common from '../../../../messages/en/common.json';
import issue from '../../../../messages/en/issue.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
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

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function press(target: Element, init: KeyboardEventInit) {
  return target.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
  );
}

async function renderForm(
  entry?: { minutes: number; spentOn: string; note: string | null },
  saving = false,
) {
  const submitted: Partial<WorklogInput>[] = [];
  let cancelled = 0;
  const { default: WorklogForm } = await import('./WorklogForm');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
        <WorklogForm
          entry={entry}
          day="2026-12-25"
          saving={saving}
          onSubmit={(input: Partial<WorklogInput>) => submitted.push(input)}
          onCancel={() => {
            cancelled++;
          }}
        />
      </NextIntlClientProvider>,
    ),
  );
  return { submitted, cancelled: () => cancelled };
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

describe('WorklogForm', () => {
  it('adds a line on Enter in the note and saves the multiline note on Ctrl+Enter', async () => {
    const { submitted } = await renderForm();
    const time = document.querySelector<HTMLInputElement>('input')!;
    const note = document.querySelector<HTMLTextAreaElement>('textarea')!;

    await act(async () => setValue(time, '30m'));
    await act(async () => setValue(note, 'First step\nSecond step'));
    let addsLine = false;
    await act(async () => {
      addsLine = press(note, { key: 'Enter' });
    });
    assert.equal(addsLine, true);
    assert.equal(submitted.length, 0);

    await act(async () => press(note, { key: 'Enter', ctrlKey: true }));
    assert.deepEqual(submitted, [
      { minutes: 30, spentOn: '2026-12-25', note: 'First step\nSecond step' },
    ]);
  });

  it('saves on Cmd+Enter in the note', async () => {
    const { submitted } = await renderForm();
    await act(async () => setValue(document.querySelector<HTMLInputElement>('input')!, '1h'));
    const note = document.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => setValue(note, 'One line'));

    await act(async () => press(note, { key: 'Enter', metaKey: true }));
    assert.deepEqual(submitted, [{ minutes: 60, spentOn: '2026-12-25', note: 'One line' }]);
  });

  it('keeps Enter in the duration field as save', async () => {
    const { submitted } = await renderForm();
    const time = document.querySelector<HTMLInputElement>('input')!;
    await act(async () => setValue(time, '45m'));

    await act(async () => press(time, { key: 'Enter' }));
    assert.deepEqual(submitted, [{ minutes: 45, spentOn: '2026-12-25', note: null }]);
  });

  for (const field of ['input', 'textarea', 'button']) {
    it(`cancels with Escape from the ${field} and handles the key`, async () => {
      const { submitted, cancelled } = await renderForm();
      let unhandled = true;

      await act(async () => {
        unhandled = press(document.querySelector(field)!, { key: 'Escape' });
      });
      assert.equal(cancelled(), 1);
      assert.equal(unhandled, false);
      assert.equal(submitted.length, 0);
    });
  }

  it('cancels with an Escape a dialog around it has already handled', async () => {
    const { cancelled } = await renderForm();
    document.addEventListener('keydown', (e) => e.preventDefault(), { capture: true });
    await act(async () => press(document.querySelector('input')!, { key: 'Escape' }));
    assert.equal(cancelled(), 1);
  });

  it('stays open when Escape closes its calendar', async () => {
    const { cancelled } = await renderForm();
    await act(async () => document.querySelector('button')!.click());
    const calendar = document.querySelector('[data-slot="calendar"]')!;
    await act(async () => press(calendar, { key: 'Escape' }));
    assert.equal(document.querySelector('[data-slot="calendar"]'), null);
    assert.equal(cancelled(), 0);
  });

  it('edits a note without restoring a day and duration changed elsewhere', async () => {
    await renderForm({ minutes: 30, spentOn: '2026-12-21', note: 'Draft' });
    const note = document.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => setValue(note, 'Updated'));
    const { submitted } = await renderForm({ minutes: 90, spentOn: '2026-12-22', note: 'Draft' });
    await act(async () => press(note, { key: 'Enter', ctrlKey: true }));
    assert.deepEqual(submitted, [{ note: 'Updated' }]);
  });

  it('keeps an untouched note when changing the duration', async () => {
    const { submitted } = await renderForm({
      minutes: 30,
      spentOn: '2026-12-21',
      note: 'One line',
    });
    const time = document.querySelector<HTMLInputElement>('input')!;
    await act(async () => setValue(time, '45m'));
    await act(async () => press(time, { key: 'Enter' }));
    assert.deepEqual(submitted, [{ minutes: 45 }]);
  });

  it('sends null when a note is cleared', async () => {
    const { submitted } = await renderForm({ minutes: 30, spentOn: '2026-12-21', note: 'Draft' });
    const note = document.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => setValue(note, ''));
    await act(async () => press(note, { key: 'Enter', ctrlKey: true }));
    assert.deepEqual(submitted, [{ note: null }]);
  });

  it('does not save again while a save is pending', async () => {
    const { submitted } = await renderForm(
      { minutes: 30, spentOn: '2026-12-25', note: 'One line' },
      true,
    );
    const time = document.querySelector<HTMLInputElement>('input')!;
    const note = document.querySelector<HTMLTextAreaElement>('textarea')!;

    assert.equal(time.readOnly, true);
    assert.equal(note.readOnly, true);
    await act(async () => press(time, { key: 'Enter' }));
    await act(async () => press(note, { key: 'Enter', ctrlKey: true }));
    assert.equal(submitted.length, 0);
  });

  it('does not save more than 24 hours', async () => {
    const { submitted } = await renderForm({
      minutes: 24 * 60 + 1,
      spentOn: '2026-12-25',
      note: null,
    });
    await act(async () => press(document.querySelector('input')!, { key: 'Enter' }));
    assert.equal(submitted.length, 0);
  });

  it('keeps the line breaks of an entry being changed', async () => {
    await renderForm({ minutes: 30, spentOn: '2026-12-25', note: 'First step\nSecond step' });
    assert.equal(
      document.querySelector<HTMLTextAreaElement>('textarea')!.value,
      'First step\nSecond step',
    );
  });
});
