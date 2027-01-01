import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { copyText } from '@/utils/clipboard';
import type { IssueActionGroup, IssueActionItem } from './IssueActionsMenu';
import issue from '../../../../../messages/en/issue.json';
import common from '../../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'PointerEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let picked: string[];

function item(label: string, destructive = false): IssueActionItem {
  return { key: label, label, icon: null, run: () => picked.push(label), destructive };
}

async function render(groups: IssueActionGroup[]) {
  const { default: IssueActionsMenu } = await import('./IssueActionsMenu');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ issue, common }} timeZone="UTC">
        <IssueActionsMenu groups={groups} size="icon-xs" />
      </NextIntlClientProvider>,
    ),
  );
}

const trigger = () => document.querySelector<HTMLElement>('button[aria-haspopup="menu"]');

const press = (target: Element, key: string) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

// Opens the menu and returns its items.
async function menuItems(): Promise<HTMLElement[]> {
  await press(trigger()!, 'Enter');
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

const labels = (items: HTMLElement[]) => items.map((i) => i.textContent ?? '');

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  picked = [];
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
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('IssueActionsMenu', () => {
  it('lists the groups in their order, a separator between two, an empty one left out', async () => {
    await render([
      { items: [item('Copy branch name'), item('Copy Prompt')] },
      { items: [] },
      { items: [item('Delete issue', true)] },
    ]);

    const list = await menuItems();
    assert.deepEqual(labels(list), ['Copy branch name', 'Copy Prompt', 'Delete issue']);
    assert.equal(document.querySelectorAll('[role="separator"]').length, 1);
    assert.equal(list.at(-1)!.dataset.variant, 'destructive');

    await act(async () => list[1].click());
    assert.deepEqual(picked, ['Copy Prompt']);
  });

  it('copies from an item without the Clipboard API', async () => {
    let copied = '';
    let result: Promise<boolean> | undefined;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    // An open menu keeps focus inside itself, so only a selection inside it can be copied.
    document.execCommand = (command: string) => {
      const field = document.querySelector<HTMLTextAreaElement>('[role="menu"] textarea');
      if (command !== 'copy' || !field) return false;
      copied = field.value;
      return true;
    };
    await render([
      {
        items: [
          {
            key: 'copy',
            label: 'Copy short link',
            icon: null,
            run: () => {
              result = copyText('https://example.test/i/ABC-1');
            },
          },
        ],
      },
    ]);

    const [copy] = await menuItems();
    await act(async () => copy.click());
    assert.equal(await result, true);
    assert.equal(copied, 'https://example.test/i/ABC-1');
  });

  it('leaves out a menu with nothing in it', async () => {
    await render([{ items: [] }, { items: [] }]);
    assert.equal(trigger(), null);
  });

  it('hides its button where every group is hidden', async () => {
    await render([{ items: [item('Copy branch name')], className: 'md:hidden' }]);
    assert.ok(trigger()!.classList.contains('md:hidden'));

    await render([
      { items: [item('Copy branch name')], className: 'md:hidden' },
      { items: [item('Archive issue')] },
    ]);
    assert.ok(!trigger()!.classList.contains('md:hidden'));
  });

  it("searches a long list of a team's actions", async () => {
    const names = Array.from({ length: 9 }, (_, i) => `Action ${i + 1}`);
    await render([
      {
        items: [{ key: 'team', label: 'Actions', icon: null, items: names.map((n) => item(n)) }],
      },
    ]);

    const [submenu] = await menuItems();
    await press(submenu, 'ArrowRight');
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Search"]')!;
    assert.ok(search);

    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(search, '7');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const shown = labels([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]);
    assert.deepEqual(
      shown.filter((label) => label.startsWith('Action ')),
      ['Action 7'],
    );
  });
});
