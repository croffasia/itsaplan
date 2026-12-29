import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import settings from '../../../../../messages/en/settings.json';
import common from '../../../../../messages/en/common.json';

it('submits the field as opened, retains the draft on conflict and refreshes the project', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const originals = new Map<string, PropertyDescriptor | undefined>();
  function install(name: string, value: unknown) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  for (const key of [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLFormElement',
    'Node',
    'NodeFilter',
    'Event',
    'CustomEvent',
    'Element',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'localStorage',
  ]) {
    install(key, dom.window[key]);
  }
  install(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  install('IS_REACT_ACT_ENVIRONMENT', true);
  let body: Record<string, unknown> = {};
  install('fetch', async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'PATCH') return new Promise(() => {});
    body = JSON.parse(String(init.body));
    return Response.json({ error: 'Field changed' }, { status: 409 });
  });
  const field: CustomField = {
    id: 8,
    name: 'Priority',
    issueTypeId: null,
    fieldType: 'select',
    memberScope: null,
    showInBody: false,
    position: 0,
    options: [{ id: 4, value: 'Low', color: '#555555', position: 0 }],
  };
  const client = new QueryClient();
  const key = qk.project('MKT');
  client.setQueryData(key, {});
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.querySelector('#root')!);
  try {
    const { default: SettingsCustomFields } = await import('./SettingsCustomFields');
    async function render(current: CustomField) {
      const project = {
        project: { ref: 'MKT' },
        customFields: [current],
        issueTypes: [],
      } as unknown as ProjectDetail;
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" messages={{ settings, common }} timeZone="UTC">
              <SettingsCustomFields project={project} />
            </NextIntlClientProvider>
          </QueryClientProvider>,
        ),
      );
    }
    await render(field);
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[title="Edit field"]')!.click(),
    );
    await render({
      ...field,
      options: [...field.options, { id: 5, value: 'High', color: '#555555', position: 1 }],
    });
    const option = document.querySelector<HTMLInputElement>('input[value="Low"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(option, ' ');
      option.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.ok(document.body.textContent?.includes(settings.customFields.optionsRemovedWarning));
    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(),
    );
    assert.deepEqual(body.onlyIfUnchanged, field);
    assert.deepEqual(body.options, []);
    assert.equal(client.getQueryState(key)?.isInvalidated, true);
    assert.ok(document.querySelector('#custom-field-name'));
    assert.equal(option.value, ' ');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
