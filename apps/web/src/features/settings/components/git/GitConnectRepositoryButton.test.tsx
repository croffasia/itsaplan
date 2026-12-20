import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import * as navigation from 'next/navigation';
import { JSDOM } from 'jsdom';
import type { GitProviderConnection } from '@/lib/api/endpoints/git';
import settings from '../../../../../messages/en/settings.json';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

const git = settings.git;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let restoreParams: () => void;

const connection = (
  id: number,
  provider: GitProviderConnection['provider'],
  authType: GitProviderConnection['authType'],
): GitProviderConnection =>
  ({
    id,
    provider,
    authType,
    baseUrl: 'https://github.com',
    accountLogin: 'octo',
    repositories: [],
    createdAt: '2026-11-24T00:00:00.000Z',
    updatedAt: '2026-11-24T00:00:00.000Z',
  }) as GitProviderConnection;

async function render() {
  const { default: GitConnectRepositoryButton } = await import('./GitConnectRepositoryButton');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ settings }} timeZone="UTC">
        <GitConnectRepositoryButton
          connections={[connection(1, 'github', 'github_app'), connection(2, 'gitlab', 'token')]}
          teamRef="team-7"
          canManageTeam={false}
          onPick={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/acme/settings/git',
    pretendToBeVisual: true,
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    NodeFilter: dom.window.NodeFilter,
    DocumentFragment: dom.window.DocumentFragment,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    HTMLButtonElement: dom.window.HTMLButtonElement,
    SVGElement: dom.window.SVGElement,
    ShadowRoot: dom.window.ShadowRoot,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    MouseEvent: dom.window.MouseEvent,
    KeyboardEvent: dom.window.KeyboardEvent,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const params = spyOn(navigation, 'useParams').mockReturnValue({ workspaceSlug: 'acme' });
  restoreParams = () => params.mockRestore();
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  restoreParams();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('GitConnectRepositoryButton', () => {
  it('shows GitHub App for a GitHub App connection and the provider label for a token connection', async () => {
    await render();
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    assert.ok(trigger);
    await act(async () => {
      trigger.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    assert.deepEqual(items, [`${git.nativeGithubApp} · octo`, `GitLab · octo`]);
  });
});
