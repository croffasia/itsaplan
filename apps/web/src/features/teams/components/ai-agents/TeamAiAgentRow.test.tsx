import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import * as auth from '@/lib/auth-client';
import teams from '../../../../../messages/en/teams.json';
import common from '../../../../../messages/en/common.json';
import { AgentSectionProvider } from '../../context/agentSection';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

// Editing or deleting an agent acts on it in every project it works in, so a member who
// shares only some of them is offered neither, although their role may edit agents.
const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let restoreSession: () => void;
let edited = 0;
let chatted = 0;

const agent = (canManage: boolean): AiAgent => ({
  id: 4,
  teamId: 1,
  projects: [{ id: 1, key: 'MKT', ref: 'MKT', name: 'Marketing' }],
  userId: 'bot',
  name: 'Bot',
  username: 'bot',
  image: null,
  kind: 'internal',
  modelCredentialId: null,
  model: null,
  instructions: null,
  tools: [],
  temperature: null,
  reasoningEffort: null,
  maxSteps: null,
  runTimeoutSec: null,
  memoryEnabled: false,
  memoryLastMessages: null,
  triggerOnMention: false,
  triggerOnAssign: false,
  fieldTriggers: [],
  delegationDelaySec: 0,
  ownerUserId: null,
  ownerName: null,
  runnerScope: 'team',
  lastSeenAt: null,
  invocationUrl: null,
  createdAt: new Date(0).toISOString(),
  apiKeyStart: null,
  modelProvider: null,
  actionCount: 0,
  skillCount: 0,
  toolCount: 0,
  canManage,
  chatEnabled: true,
});

const ownerOnly = (ownerUserId: string): AiAgent => ({
  ...agent(true),
  kind: 'external',
  runnerScope: 'owner',
  ownerUserId,
});

// `chat` renders the row of the list under Home, which chats with the agent itself.
async function render(row: AiAgent, chat = false) {
  const { TeamAiAgentRow } = await import('./TeamAiAgentRow');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ teams, common }} timeZone="UTC">
        <AgentSectionProvider
          teamId={1}
          permissions={{ read: true, create: true, edit: true, delete: true }}
        >
          <table>
            <tbody>
              <TeamAiAgentRow
                agent={row}
                providerLabel={(key) => key}
                onChat={
                  chat
                    ? () => {
                        chatted += 1;
                      }
                    : undefined
                }
                onTestChat={chat ? undefined : () => {}}
                onRuns={() => {}}
                onEdit={() => {
                  edited += 1;
                }}
                onDelete={() => {}}
                joinsNewProjects={false}
                joinsNewProjectsPending={false}
              />
            </tbody>
          </table>
        </AgentSectionProvider>
      </NextIntlClientProvider>,
    ),
  );
}

// The items of the row's menu, once it is open.
async function menuItems(): Promise<string[]> {
  const trigger = document.querySelector('button[aria-haspopup="menu"]')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent ?? '');
}

function chatButton() {
  const label = common.agentChat.title.replace('{agent}', 'Bot');
  return document.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: { user: { id: 'viewer' } },
    isPending: false,
    error: null,
  });
  restoreSession = () => session.mockRestore();
  edited = 0;
  chatted = 0;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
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

describe('TeamAiAgentRow', () => {
  it('opens the editor and offers deleting an agent the viewer may manage', async () => {
    await render(agent(true));

    await act(async () => (document.querySelector('tr') as HTMLElement).click());
    assert.equal(edited, 1);
    const items = await menuItems();
    assert.ok(items.some((i) => i.includes(common.edit)));
    assert.ok(items.some((i) => i.includes(common.delete)));
  });

  it('offers neither editing nor deleting an agent the viewer may not manage', async () => {
    await render(agent(false));

    await act(async () => (document.querySelector('tr') as HTMLElement).click());
    assert.equal(edited, 0);
    const items = await menuItems();
    assert.ok(items.some((i) => i.includes(teams.agents.runHistory)));
    assert.ok(!items.some((i) => i.includes(common.edit)));
    assert.ok(!items.some((i) => i.includes(common.delete)));
  });

  it('offers the test chat of an agent with chat on', async () => {
    await render(agent(true));

    assert.ok((await menuItems()).some((i) => i.includes(teams.agents.testChat)));
  });

  it('does not offer the test chat of an agent with chat off', async () => {
    await render({ ...agent(true), chatEnabled: false });

    assert.ok(!(await menuItems()).some((i) => i.includes(teams.agents.testChat)));
  });

  // The api refuses everyone else's messages to such an agent.
  it("does not offer the test chat of another member's owner-only external agent", async () => {
    await render(ownerOnly('someone'));

    assert.ok(!(await menuItems()).some((i) => i.includes(teams.agents.testChat)));
  });

  it('offers the test chat of an owner-only external agent to its owner', async () => {
    await render(ownerOnly('viewer'));

    assert.ok((await menuItems()).some((i) => i.includes(teams.agents.testChat)));
  });

  it("opens the editor from the Home row of another member's owner-only agent", async () => {
    await render(ownerOnly('someone'), true);

    await act(async () => (document.querySelector('tr') as HTMLElement).click());
    assert.equal(chatted, 0);
    assert.equal(edited, 1);
    assert.equal(chatButton(), null);
  });

  it('opens the chat with the agent from the row and its own button under Home', async () => {
    await render(agent(true), true);

    await act(async () => (document.querySelector('tr') as HTMLElement).click());
    await act(async () => chatButton()!.click());
    assert.equal(chatted, 2);
    assert.equal(edited, 0);
    assert.ok(!(await menuItems()).some((i) => i.includes(teams.agents.testChat)));
  });

  it('opens the editor from the row of an agent with chat off under Home', async () => {
    await render({ ...agent(true), chatEnabled: false }, true);

    await act(async () => (document.querySelector('tr') as HTMLElement).click());
    assert.equal(edited, 1);
    assert.equal(chatted, 0);
    assert.equal(chatButton(), null);
  });
});
