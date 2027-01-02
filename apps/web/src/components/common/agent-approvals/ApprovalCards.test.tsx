import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { qk } from '@/services/queryKeys';
import approvals from '../../../../messages/en/approvals.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
  'fetch',
] as const;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
// The api's answers to the decisions, held back until a test lets one go.
let answers: Map<number, () => void>;
let decided: Set<number>;

const request = (id: number, over: Partial<AgentApproval> = {}) =>
  ({
    id,
    status: 'pending',
    title: 'Delete work item',
    action: 'delete_issue',
    args: { title: `Old ${id}` },
    refs: {},
    subject: null,
    assignee: { id: 'u', name: 'Ann', image: null },
    decidedBy: null,
    decidedAt: null,
    comment: null,
    result: null,
    failed: false,
    isCutOff: false,
    canDecide: true,
    canOpen: false,
    createdAt: '2026-12-24T10:00:00.000Z',
    ...over,
  }) as AgentApproval;

const done: Partial<AgentApproval> = {
  status: 'approved',
  result: '',
  decidedBy: { id: 'u', name: 'Ann', image: null },
  decidedAt: '2026-12-24T10:01:00.000Z',
};

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  answers = new Map();
  decided = new Set();
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    navigator: { configurable: true, value: { userAgent: '' } },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (url: string) => {
        const [, id, decision] = String(url).match(/agent-approvals\/(\d+)(\/decision)?/) ?? [];
        if (!id) return Response.json({});
        if (decision) {
          await new Promise<void>((resolve) => answers.set(Number(id), resolve));
          decided.add(Number(id));
        }
        return Response.json(request(Number(id), decided.has(Number(id)) ? done : {}));
      },
    },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function render(ids: number[], onSend?: (text: string) => void) {
  for (const id of ids) client.setQueryData(qk.agentApproval(id), request(id));
  const { default: ApprovalCards } = await import('./ApprovalCards');
  const { SyncProvider } = await import('@/context/syncContext');
  const { RelativeTimeProvider } = await import('@/context/relativeTimeContext');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ approvals }}>
          <SyncProvider>
            <RelativeTimeProvider>
              <ApprovalCards ids={ids} isLast onSend={onSend} />
            </RelativeTimeProvider>
          </SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

const buttons = (label: string) =>
  Array.from(document.querySelectorAll('button')).filter((one) => one.textContent === label);
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
const answer = async (id: number) => {
  answers.get(id)!();
  await settle();
};

it('goes on once after two decisions made while the first is still carried out', async () => {
  const sent: string[] = [];
  await render([1, 2], (text) => sent.push(text));
  for (const button of buttons(approvals.approve)) await act(async () => button.click());
  await settle();

  await answer(2);
  assert.deepEqual(sent, []);
  await answer(1);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Old 1.*\n.*Old 2/);
});

it('goes on when the card showed the outcome before the decision was answered', async () => {
  const sent: string[] = [];
  await render([1], (text) => sent.push(text));
  await act(async () => buttons(approvals.approve)[0].click());
  client.setQueryData(qk.agentApproval(1), request(1, { ...done, result: null }));
  await settle();
  assert.equal(buttons(approvals.approve).length, 0);

  await answer(1);
  assert.equal(sent.length, 1);
});

it('offers to go on, and does not by itself, when someone decided elsewhere', async () => {
  const sent: string[] = [];
  await render([1], (text) => sent.push(text));
  client.setQueryData(qk.agentApproval(1), request(1, done));
  await settle();
  assert.deepEqual(sent, []);
  await act(async () => buttons(approvals.chat.continue)[0].click());
  assert.equal(sent.length, 1);
});

it('offers to go on after an approved call that was cut off', async () => {
  const sent: string[] = [];
  await render([1], (text) => sent.push(text));
  client.setQueryData(qk.agentApproval(1), request(1, { ...done, result: null }));
  await settle();
  assert.equal(buttons(approvals.chat.continue).length, 0);

  client.setQueryData(qk.agentApproval(1), request(1, { ...done, result: null, isCutOff: true }));
  await settle();
  await act(async () => buttons(approvals.chat.continue)[0].click());
  assert.equal(sent.length, 1);
});
