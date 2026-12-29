import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { PermissionCatalog, PermissionResource, Permissions } from '@/lib/api/endpoints/roles';
import { matrixFromCatalog } from '@/utils/permissions';
import common from '../../../../messages/en/common.json';
import permissionMessages from '../../../../messages/en/permissions.json';

const actions = ['read', 'create', 'edit', 'delete'];
const catalog = {
  resources: [
    { key: 'work_items', actions },
    { key: 'cycles', actions, needsWorkItems: true },
    { key: 'webhooks', actions, needsWorkItems: true },
    { key: 'documents', actions },
  ],
  actions,
} as PermissionCatalog;

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'HTMLInputElement',
  'HTMLSelectElement',
  'SVGElement',
  'DocumentFragment',
  'Event',
  'CustomEvent',
  'KeyboardEvent',
  'MouseEvent',
  'FocusEvent',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let held: Permissions;

async function render(resource: PermissionResource, source: unknown) {
  const { default: AccessLevelField } = await import('./AccessLevelField');
  function Form() {
    const [permissions, setPermissions] = useState(() => matrixFromCatalog(catalog, source));
    held = permissions;
    return (
      <AccessLevelField
        name={permissionMessages.resources[resource as 'webhooks']}
        resources={[resource]}
        catalog={catalog}
        permissions={permissions}
        onChange={setPermissions}
      />
    );
  }
  const messages = { common, permissions: permissionMessages };
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <Form />
      </NextIntlClientProvider>,
    ),
  );
}

async function pick(level: string) {
  const trigger = document.querySelector<HTMLElement>('[role="combobox"]')!;
  await act(async () => {
    trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) =>
    o.textContent!.startsWith(level),
  );
  assert.ok(option);
  await act(async () => {
    option.focus();
    option.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

const dialog = () => document.querySelector('[role="dialog"]');
const named = () => [...dialog()!.querySelectorAll('li')].map((item) => item.textContent);

async function press(label: string) {
  const button = [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === label);
  assert.ok(button);
  await act(async () => button.click());
}

const reads = () => catalog.resources.map(({ key }) => key).filter((key) => held[key].read);

describe('AccessLevelField', () => {
  beforeEach(async () => {
    originals = new Map(
      replacedGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
    );
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'https://app.test/',
      pretendToBeVisual: true,
    });
    const { window } = dom;
    Object.assign(window.Element.prototype, {
      scrollIntoView() {},
      hasPointerCapture: () => false,
      releasePointerCapture() {},
    });
    class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.assign(window, { ResizeObserver, IS_REACT_ACT_ENVIRONMENT: true });
    for (const key of replacedGlobals) {
      const value = key === 'window' ? window : window[key as keyof typeof window];
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    const { createRoot } = await import('react-dom/client');
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    for (const [key, original] of originals) {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  });

  it('saves the client template without copying internal access from the default role', async () => {
    const { default: RoleEditorPanel } = await import('./RoleEditorPanel');
    const editorCatalog = {
      ...catalog,
      resources: [
        ...catalog.resources,
        { key: 'issue_comments', actions: ['create'], needsWorkItems: true },
        { key: 'internal_comments', actions: ['read', 'create'], needsWorkItems: true },
      ],
    } as PermissionCatalog;
    const member = {
      id: 1,
      name: 'Member',
      system: true,
      isDefault: true,
      createdAt: '',
      permissions: matrixFromCatalog(editorCatalog, {
        work_items: { read: true, create: true, edit: true },
        internal_comments: { read: true, create: true },
      }),
    };
    const saved: Permissions[] = [];
    await act(async () =>
      root.render(
        <NextIntlClientProvider
          locale="en"
          messages={{ common, permissions: permissionMessages }}
          timeZone="UTC"
        >
          <RoleEditorPanel
            role={null}
            roles={[member]}
            catalog={editorCatalog}
            saving={false}
            onSave={async ({ permissions }) => saved.push(permissions)}
            onClose={() => {}}
          />
        </NextIntlClientProvider>,
      ),
    );
    const input = document.querySelector<HTMLInputElement>('#role-name')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'Client',
      );
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await pick(permissionMessages.editor.client);
    assert.ok(document.body.textContent?.includes(permissionMessages.editor.clientHint));
    const save = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === permissionMessages.editor.createRole,
    )!;
    await act(async () => save.click());
    assert.deepEqual(saved, [
      matrixFromCatalog(editorCatalog, {
        work_items: { read: true },
        issue_comments: { create: true },
      }),
    ]);
  });

  it('asks before a level opens the work items, and leaves the role alone on Cancel', async () => {
    await render('webhooks', {});
    await pick('Full access');
    assert.match(dialog()!.textContent!, /Turn on more permissions\?/);
    assert.deepEqual(named(), ['Work items (View)']);
    assert.deepEqual(reads(), []);

    await press('Cancel');
    assert.equal(dialog(), null);
    assert.deepEqual(reads(), []);

    await pick('Full access');
    await press('Turn on');
    assert.equal(dialog(), null);
    assert.deepEqual(reads(), ['work_items', 'webhooks']);
    assert.equal(held.webhooks.delete, true);
  });

  it('names what closes together with the work items', async () => {
    const read = { read: true };
    await render('work_items', { work_items: read, webhooks: read, documents: read });
    await pick('No access');
    assert.deepEqual(named(), ['Webhooks']);

    await press('Turn off');
    assert.deepEqual(reads(), ['documents']);
  });

  it('asks nothing when a level changes only its own resource', async () => {
    await render('webhooks', { work_items: { read: true } });
    await pick('View');
    assert.equal(dialog(), null);
    assert.deepEqual(reads(), ['work_items', 'webhooks']);
  });
});
