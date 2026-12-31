import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { ProjectAccessCtx } from '@/context/shellContext';
import common from '../../../../../messages/en/common.json';
import settings from '../../../../../messages/en/settings.json';

const fromWindow = [
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'Event',
  'CustomEvent',
  'KeyboardEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let reads: number;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  reads = 0;
  Object.defineProperty(dom.window.navigator, 'clipboard', {
    configurable: true,
    value: {
      readText: async () => {
        reads += 1;
        return '';
      },
      writeText: async () => {},
    },
  });
  for (const name of fromWindow) {
    const value = dom.window[name];
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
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

// Renders the toolbar for a member with these states flags and presses Ctrl+V once.
async function pasteWith(states: Record<string, boolean>) {
  const { default: StatesToolbar } = await import('./StatesToolbar');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const access = {
    viewer: { role: 'member', via: 'member', teamRole: null },
    permissions: { states } as ProjectScaffold['permissions'],
  } as Pick<ProjectScaffold, 'viewer' | 'permissions'>;
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
          <ProjectAccessCtx.Provider value={access}>
            <StatesToolbar projectKey="ops.MKT" columns={[]} />
          </ProjectAccessCtx.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    document.body.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

it('leaves Ctrl+V alone for a member who cannot create states', async () => {
  await pasteWith({ read: true });
  assert.equal(reads, 0);
});

it('leaves Ctrl+V alone for a member who can create but not edit states', async () => {
  await pasteWith({ read: true, create: true });
  assert.equal(reads, 0);
});

it('pastes states on Ctrl+V for a member who can create and edit them', async () => {
  await pasteWith({ read: true, create: true, edit: true });
  assert.equal(reads, 1);
});
