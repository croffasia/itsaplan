import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import * as auth from '@/lib/auth-client';
import type {
  TemplatePublisher,
  WorkspaceProjectTemplate,
} from '@/lib/api/endpoints/project-templates';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'fetch',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const template: WorkspaceProjectTemplate = {
  id: 3,
  name: 'Kanban',
  description: '',
  teamIds: null,
  createdAt: new Date(0).toISOString(),
  publication: {
    url: 'https://itsaplan.dev/templates/page000001',
    publishedAt: new Date(0).toISOString(),
  },
};
const strings = teams.templates.publish;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let restoreSession: () => void;
let publisher: TemplatePublisher | null;
let unlinks: number;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  publisher = { email: 'ann@example.com', authorName: 'Ann', authorUrl: null };
  unlinks = 0;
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
    fetch: {
      configurable: true,
      value: async (_input: string | URL | Request, init?: RequestInit) => {
        if (init?.method !== 'DELETE') return Response.json({ publisher });
        unlinks += 1;
        publisher = null;
        return new Response(null, { status: 204 });
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: null,
    isPending: false,
    error: null,
  });
  restoreSession = () => session.mockRestore();
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  restoreSession();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

function button(label: string) {
  return [...document.querySelectorAll('button')].find((b) => b.textContent === label);
}

async function render() {
  const { default: WorkspaceTemplatePublishDialog } =
    await import('./WorkspaceTemplatePublishDialog');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
          <WorkspaceTemplatePublishDialog workspaceId={1} template={template} onClose={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

async function chooseFromMenu(label: string) {
  const menu = document.querySelector(`button[aria-label="${strings.account}"]`)!;
  await act(async () => {
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (i) => i.textContent === label,
  );
  assert.ok(item);
  await act(async () => item.click());
  await settle();
}

async function chooseUnlink() {
  await render();
  await chooseFromMenu(strings.unlink);
}

// The pages it published stay up, and only that address can take them down.
it('asks before it unlinks the workspace from the gallery', async () => {
  await chooseUnlink();

  assert.equal(unlinks, 0);
  const text = document.body.textContent ?? '';
  assert.ok(text.includes(strings.unlinkConfirm));
  assert.ok(text.includes(strings.unlinkHint.replace('{email}', 'ann@example.com')));

  await act(async () => button(strings.unlink)!.click());
  await settle();
  assert.equal(unlinks, 1);
  assert.ok(!(document.body.textContent ?? '').includes(strings.unlinkConfirm));
});

it('keeps the link when the question is answered with Keep', async () => {
  await chooseUnlink();

  await act(async () => button(strings.keep)!.click());
  assert.equal(unlinks, 0);
  assert.ok(!(document.body.textContent ?? '').includes(strings.unlinkConfirm));
});

it('closes the unlink question when Change email is chosen', async () => {
  await chooseUnlink();
  await chooseFromMenu(strings.changeEmail);

  await act(async () => button(common.cancel)!.click());
  await settle();
  assert.equal(unlinks, 0);
  assert.ok(!(document.body.textContent ?? '').includes(strings.unlinkConfirm));
});
