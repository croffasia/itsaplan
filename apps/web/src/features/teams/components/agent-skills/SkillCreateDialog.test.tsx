import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

// What the dialog reads from the browser.
const fromWindow = [
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
const markdown = '---\nname: triage\ndescription: Sort new issues\n---\n\nSort them.';
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let posted: unknown[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  posted = [];
  for (const name of fromWindow) {
    const value = dom.window[name];
    // Functions such as getComputedStyle need the window as `this`; classes stay as they are.
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (_input: string | URL | Request, init?: RequestInit) => {
        posted.push(JSON.parse(String(init?.body)));
        return Response.json({ id: 7, name: 'triage' });
      },
    },
  });
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

// The team settings page opens the dialog without onCreated.
it('creates a written skill when no onCreated is given', async () => {
  const { SkillCreateDialog } = await import('./SkillCreateDialog');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  let closed = false;
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
          <SkillCreateDialog teamId={1} teamName="Team" onClose={() => (closed = true)} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });

  const textarea = document.querySelector('textarea')!;
  const setValue = Object.getOwnPropertyDescriptor(
    dom.window.HTMLTextAreaElement.prototype,
    'value',
  )!;
  await act(async () => {
    setValue.set!.call(textarea, markdown);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  const create = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === teams.skills.create,
  )!;
  await act(async () => {
    create.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  assert.deepEqual(posted, [{ source: 'inline', name: null, markdown }]);
  assert.ok(closed);
});
