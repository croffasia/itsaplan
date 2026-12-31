import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type {
  TemplatePublisher,
  WorkspaceProjectTemplate,
} from '@/lib/api/endpoints/project-templates';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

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
const ann: TemplatePublisher = { email: 'ann@example.com', authorName: 'Ann', authorUrl: null };
const strings = teams.templates.deleteDialog;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let publisher: TemplatePublisher | null;
let loading: boolean;
let failing: boolean;

beforeEach(async () => {
  loading = false;
  failing = false;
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
      value: () =>
        loading
          ? new Promise<never>(() => {})
          : Promise.resolve(
              failing
                ? Response.json({ error: 'down' }, { status: 500 })
                : Response.json({ publisher }),
            ),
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

async function render() {
  const { default: WorkspaceTemplateDeleteDialog } =
    await import('./WorkspaceTemplateDeleteDialog');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
          <WorkspaceTemplateDeleteDialog workspaceId={1} template={template} onClose={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  const confirm = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === strings.confirm,
  );
  assert.ok(confirm);
  return { text: document.body.textContent ?? '', confirm };
}

it('says the page goes offline with the template while the workspace is linked', async () => {
  publisher = ann;
  const { text, confirm } = await render();
  assert.ok(text.includes(strings.galleryNote));
  assert.equal(confirm.disabled, false);
});

// The api refuses the delete then, because only the key of that address takes the page down.
it('asks to link the address again before a published template is deleted', async () => {
  publisher = null;
  const { text, confirm } = await render();
  assert.ok(text.includes(strings.galleryUnlinked));
  assert.ok(!text.includes(strings.galleryNote));
  assert.equal(confirm.disabled, true);
});

it('keeps a published template from being deleted while the publisher loads', async () => {
  loading = true;
  const { confirm } = await render();
  assert.equal(confirm.disabled, true);
});

// The api still refuses the delete when no address is linked, so a failed read leaves it to that.
it('offers the delete when the publisher cannot be read', async () => {
  failing = true;
  const { text, confirm } = await render();
  assert.ok(text.includes(strings.galleryNote));
  assert.equal(confirm.disabled, false);
});
