import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { MatrixIssue, MatrixProject } from '@/lib/api/endpoints/responsibilities';
import common from '../../../../messages/en/common.json';
import responsibilities from '../../../../messages/en/responsibilities.json';

const issue: MatrixIssue = {
  id: 17,
  sequenceNumber: 4,
  identifier: 'OPS-4',
  title: 'Test the release',
  status: 'Open',
  parentId: null,
  initiative: null,
  unavailable: [],
  owner: [],
  responsible: ['human'],
  consulted: [],
  informed: [],
};
const project: MatrixProject = {
  id: 1,
  name: 'Operations',
  ref: 'team.OPS',
  canConfigure: true,
  canEdit: true,
  canReadInitiatives: true,
  config: {
    enabled: true,
    framework: 'RACI',
    owner: 5,
    responsible: 6,
    consulted: null,
    informed: null,
  },
  fields: [
    { id: 5, name: 'Approver', fieldType: 'member', memberScope: 'humans' },
    { id: 6, name: 'Team', fieldType: 'multi_member', memberScope: 'all' },
  ],
  members: [
    { id: 'human', name: 'Alice', isAgent: false },
    { id: 'agent', name: 'Release bot', isAgent: true },
  ],
  issues: [issue],
};
const globals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLFormElement',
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
  'fetch',
] as const;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let writes: unknown[];

beforeEach(async () => {
  originals = new Map(
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: 'https://app.test/', pretendToBeVisual: true });
  writes = [];
  Object.assign(dom.window.HTMLElement.prototype, {
    scrollIntoView() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  });
  Object.assign(dom.window, {
    IS_REACT_ACT_ENVIRONMENT: true,
    __ITSAPLAN_ENV__: { apiUrl: 'https://api.test' },
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    fetch: async (input: RequestInfo | URL, init: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === '/sync/rev') return Response.json({ revs: { 'board:1': '1' } });
      const body = JSON.parse(String(init.body));
      writes.push([init.method, path, body]);
      return Response.json(body);
    },
  });
  for (const key of globals)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: dom.window[key],
    });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  client = new QueryClient();
});

afterEach(async () => {
  // Let React Query notify subscribers before the test removes the window.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [key, original] of originals) {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function render(content: ReactNode) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, responsibilities }} timeZone="UTC">
          {content}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

async function pick(label: string, value: string) {
  const trigger = document.querySelector<HTMLElement>(`[role="combobox"][aria-label="${label}"]`);
  assert.ok(trigger);
  const enter = () => new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
  await act(async () => {
    trigger.dispatchEvent(enter());
  });
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  const target = options.find((option) => option.textContent === value);
  assert.ok(target);
  await act(async () => {
    target.focus();
    target.dispatchEvent(enter());
  });
  return options.map((option) => option.textContent);
}

function saveButton() {
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === common.save,
  );
  assert.ok(button);
  return button;
}

async function save() {
  const button = saveButton();
  assert.ok(!button.disabled);
  await act(async () => button.click());
}
const props = { workspaceId: 1, close() {} };

it('reserves the owner for a single member and maps the team field once', async () => {
  const { default: MatrixSettings } = await import('./MatrixSettings');
  const initial = {
    ...project,
    id: 2,
    ref: 'other.OPS',
    fields: [{ ...project.fields[0], id: 25 }],
    config: { ...project.config, owner: 25, responsible: null },
  };
  const target = {
    ...project,
    config: { ...project.config, enabled: false, owner: null, responsible: null },
  };
  await render(<MatrixSettings {...props} initial={initial} projects={[initial, target]} />);
  await pick(responsibilities.project, 'Operations · team.OPS');
  await act(async () => document.querySelector<HTMLElement>('[role="switch"]')!.click());
  assert.ok(saveButton().disabled);
  await pick(responsibilities.framework, 'ROCI');
  assert.deepEqual(await pick(responsibilities.owner, 'Approver'), [
    responsibilities.unmapped,
    'Approver',
  ]);
  assert.deepEqual(await pick(responsibilities.responsible, 'Team'), [
    responsibilities.unmapped,
    'Team',
  ]);
  await save();
  assert.deepEqual(writes, [
    [
      'PUT',
      '/projects/team.OPS/responsibilities',
      { ...project.config, framework: 'ROCI', previous: target.config },
    ],
  ]);
});

it('adds an agent alongside a human in a multi-member field', async () => {
  const { default: MatrixAssignment } = await import('./MatrixAssignment');
  await render(<MatrixAssignment {...props} row={{ project, issue }} role="responsible" />);
  const boxes = [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  assert.deepEqual(
    boxes.map((box) => box.checked),
    [true, false],
  );
  assert.equal(document.querySelector('[role="status"]'), null);
  await act(async () => boxes[1].click());
  assert.equal(
    document.querySelector('[role="status"]')?.textContent,
    responsibilities.agentWarning,
  );
  await save();
  assert.deepEqual(writes, [
    [
      'PUT',
      '/issues/17/fields/6',
      { userIds: ['human', 'agent'], matrix: { role: 'responsible', previous: ['human'] } },
    ],
  ]);
});

it('offers only humans in a human-only owner field', async () => {
  const { default: MatrixAssignment } = await import('./MatrixAssignment');
  await render(<MatrixAssignment {...props} row={{ project, issue }} role="owner" />);
  const radios = document.querySelectorAll<HTMLInputElement>('input[type=radio]');
  assert.equal(radios.length, 1);
  assert.equal(radios[0].closest('label')?.textContent, 'Alice');
  await act(async () => radios[0].click());
  await save();
  assert.deepEqual(writes, [
    ['PUT', '/issues/17/fields/5', { value: 'human', matrix: { role: 'owner', previous: [] } }],
  ]);
});

it('shows read-only assignments without edit controls or a partial export', async () => {
  const { default: ResponsibilitiesView } = await import('./ResponsibilitiesView');
  const { SyncProvider } = await import('@/context/syncContext');
  const { qk } = await import('@/services/queryKeys');
  const reader = { ...project, canConfigure: false, canEdit: false };
  client.setDefaultOptions({ queries: { staleTime: Infinity } });
  client.setQueryData(qk.responsibilities(1), {
    pages: [{ projects: [reader], nextCursor: issue.id }],
    pageParams: [null],
  });
  await render(
    <SyncProvider>
      <ResponsibilitiesView workspaceId={1} />
    </SyncProvider>,
  );
  assert.equal(document.querySelector('tbody a')?.getAttribute('href'), '/team/issue/OPS-4');
  assert.ok(document.querySelector('tbody')?.textContent.includes('Alice'));
  assert.equal(document.querySelector('tbody button'), null);
  const buttons = [...document.querySelectorAll('button')];
  assert.ok(!buttons.some((button) => button.textContent === responsibilities.configure));
  assert.ok(buttons.find((button) => button.textContent === responsibilities.export)?.disabled);
  assert.deepEqual(writes, []);
});

it('prevents replacement of unavailable members on an otherwise editable issue', async () => {
  const { default: MatrixAssignment } = await import('./MatrixAssignment');
  await render(
    <MatrixAssignment
      {...props}
      row={{ project, issue: { ...issue, unavailable: ['responsible'] } }}
      role="responsible"
    />,
  );
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.deepEqual(writes, []);
});

it('blocks a stale assignment when another editor changes the same role', async () => {
  const { default: MatrixAssignment } = await import('./MatrixAssignment');
  await render(<MatrixAssignment {...props} row={{ project, issue }} role="responsible" />);
  const updated = { ...issue, responsible: ['agent'] };
  await render(
    <MatrixAssignment {...props} row={{ project, issue: updated }} role="responsible" />,
  );
  assert.equal(document.querySelector('[role="alert"]')?.textContent, responsibilities.changed);
  assert.ok(saveButton().disabled);
  assert.deepEqual(writes, []);
});

it('blocks a stale configuration when another editor remaps the field', async () => {
  const { default: MatrixSettings } = await import('./MatrixSettings');
  await render(<MatrixSettings {...props} initial={project} projects={[project]} />);
  const updated = { ...project, config: { ...project.config, owner: null, consulted: 5 } };
  await render(<MatrixSettings {...props} initial={updated} projects={[updated]} />);
  assert.equal(document.querySelector('[role="alert"]')?.textContent, responsibilities.changed);
  assert.ok(saveButton().disabled);
  assert.deepEqual(writes, []);
});
