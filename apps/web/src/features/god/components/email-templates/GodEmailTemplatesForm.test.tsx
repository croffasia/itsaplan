import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { EmailTemplatesSettings } from '@/lib/api/endpoints/god';
import type { EmailSelection } from '../../hooks/useGodEmailTemplatesForm';
import god from '../../../../../messages/en/god.json';
import sections from '../../../../../messages/en/sections.json';
import common from '../../../../../messages/en/common.json';

// A layout without a required placeholder blocks Save on both tabs. The layout's own warning
// is on the Layout tab only, so the line beside Save names what is missing.

const builtIn = { subject: 'Reset', body: 'Use the link', button: 'Set' };
const defaultLayout = { html: '<div>{content}{button}</div>', css: '' };

const settings: EmailTemplatesSettings = {
  templates: [
    {
      key: 'reset',
      group: 'signIn',
      variables: [],
      hasLink: true,
      defaults: { en: builtIn },
      edits: {},
    },
  ],
  layout: defaultLayout,
  defaultLayout,
  placeholders: [
    { name: 'content', required: true },
    { name: 'button', required: true },
  ],
  canSend: true,
};

let dom: JSDOM;
let root: Root;
let queryClient: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;

const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function render(tab: EmailSelection['tab']) {
  const { default: GodEmailTemplatesForm } = await import('./GodEmailTemplatesForm');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ god, sections, common }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <GodEmailTemplatesForm
            settings={settings}
            selection={{ key: 'reset', locale: 'en', tab }}
            onSelect={() => {}}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await wait();
}

async function typeLayout(html: string) {
  const area = document.querySelector<HTMLTextAreaElement>(
    `textarea[aria-label="${god.emailTemplates.layoutHtml}"]`,
  );
  assert.ok(area, 'Missing the layout editor');
  const setValue = Object.getOwnPropertyDescriptor(
    dom.window.HTMLTextAreaElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setValue.call(area, html);
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

function saveButton() {
  const result = [...document.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === common.save,
  );
  assert.ok(result, 'Missing the Save button');
  return result;
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/god/email-templates',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
    HTMLIFrameElement: dom.window.HTMLIFrameElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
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
  originalFetch = globalThis.fetch;
  const preview = { subject: 'Reset', text: 'Use the link', html: '', from: null };
  globalThis.fetch = (async () => Response.json(preview)) as typeof fetch;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  await wait(5);
  queryClient.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('GodEmailTemplatesForm save status', () => {
  it('names the missing layout placeholder beside Save on the Emails tab', async () => {
    await render('layout');
    await typeLayout('<div>{content}</div>');
    await render('emails');

    const required = god.emailTemplates.requiredPlaceholders.replace('{names}', '{button}');
    assert.equal(saveButton().disabled, true);
    assert.ok(document.body.textContent?.includes(required));
    assert.equal(document.body.textContent?.includes(god.emailTemplates.unsaved), false);
  });
});
