import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { GitManagedRepository, GitProviderConnection } from '@/lib/api/endpoints/git';
import settings from '../../../../../messages/en/settings.json';

const git = settings.git;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;

const repository: GitManagedRepository = {
  id: 1,
  externalId: '1',
  fullName: 'acme/site',
  webUrl: 'https://github.com/acme/site',
  status: 'connected',
  lastError: null,
  issueSync: 'off',
  issueColumnId: null,
  issueComments: false,
  issueCommentsPush: false,
};

const connection = (authType: GitProviderConnection['authType']): GitProviderConnection => ({
  id: 2,
  provider: 'github',
  authType,
  baseUrl: 'https://github.com',
  accountLogin: 'acme',
  repositories: [repository],
  createdAt: '2026-11-24T00:00:00.000Z',
  updatedAt: '2026-11-24T00:00:00.000Z',
});

const meta = (provider: string) =>
  git.managedRepositoryMeta.replace('{provider}', provider).replace('{account}', 'acme');

async function render(authType: GitProviderConnection['authType']) {
  const { default: GitManagedRepositoryRow } = await import('./GitManagedRepositoryRow');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ settings }} timeZone="UTC">
          <GitManagedRepositoryRow
            projectKey="proj"
            connection={connection(authType)}
            repository={repository}
            onOpenSettings={() => {}}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/acme/settings/git',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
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
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('GitManagedRepositoryRow', () => {
  it('labels a repository of a GitHub App connection as GitHub App', async () => {
    await render('github_app');

    assert.equal(document.querySelector('p')?.textContent, meta(git.nativeGithubApp));
  });

  it('labels a repository of a token connection with the provider name', async () => {
    await render('token');

    assert.equal(document.querySelector('p')?.textContent, meta('GitHub'));
  });
});
