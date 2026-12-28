import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Worklog } from '@/lib/api/endpoints/worklogs';
import common from '../../../../messages/en/common.json';
import issue from '../../../../messages/en/issue.json';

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

const entry: Worklog = {
  id: 1,
  issueId: 2,
  userId: 'user-1',
  userName: 'Max Garmash',
  userImage: null,
  minutes: 30,
  spentOn: '2026-12-25',
  note: 'First step\nSecond step',
  createdAt: '2026-12-25T00:00:00.000Z',
};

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

it('shows a multiline note with its line breaks and wraps long words instead of truncating', async () => {
  const { default: WorklogRow } = await import('./WorklogRow');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
        <WorklogRow entry={entry} canEdit={false} onEdit={() => {}} onRemove={() => {}} />
      </NextIntlClientProvider>,
    ),
  );

  const note = document.querySelector<HTMLElement>('span[dir="auto"]')!;
  assert.equal(note.textContent, 'First step\nSecond step');
  assert.ok(note.classList.contains('whitespace-pre-line'));
  assert.ok(note.classList.contains('break-words'));
  assert.ok(!note.classList.contains('truncate'));
});
