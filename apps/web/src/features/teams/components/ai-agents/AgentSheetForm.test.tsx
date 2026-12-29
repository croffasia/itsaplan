import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AgentTool, AiAgent } from '@/lib/api/endpoints/agents';
import type { AgentSkill } from '@/lib/api/endpoints/agentSkills';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import teams from '../../../../../messages/en/teams.json';
import common from '../../../../../messages/en/common.json';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import { AgentSectionProvider } from '../../context/agentSection';

// The sheet also opens for the test chat. It offers saving only to a viewer who may
// change the agent: a role that edits agents, on an agent whose projects they all share.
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
  'HTMLFormElement',
  'ResizeObserver',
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
  'fetch',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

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

async function render(
  row: AiAgent | null,
  edit = true,
  cachedSkills?: AgentSkill[],
  onCreated: (agent: AiAgent) => void = () => {},
) {
  const { AgentSheetForm } = await import('./AgentSheetForm');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (row && cachedSkills) client.setQueryData(qk.agentSkillLinks(1, row.id), cachedSkills);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ teams, common }} timeZone="UTC">
          <AgentSectionProvider
            teamId={1}
            permissions={{ read: true, create: true, edit, delete: true }}
          >
            <AgentSheetForm agent={row} onCreated={onCreated} />
          </AgentSectionProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

const saveButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].find((b) =>
    b.textContent?.includes(teams.agents.save),
  );

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, {
    __ITSAPLAN_ENV__: { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' },
  });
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
  // The agent form's switches measure themselves; jsdom has no ResizeObserver.
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async () => Response.json({ error: 'Access denied' }, { status: 403 }),
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // The instructions editor tears down after the unmount; let it run while the page exists.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('AgentSheetForm', () => {
  it('offers saving an agent the viewer may change', async () => {
    await render(agent(true));

    assert.ok(saveButton());
  });

  it('offers no saving on an agent the viewer may not manage', async () => {
    await render(agent(false));

    assert.equal(saveButton(), undefined);
  });

  it('offers no saving to a role that does not edit agents', async () => {
    await render(agent(true), false);

    assert.equal(saveButton(), undefined);
  });

  // An external agent calls the tools enabled on it over MCP, so its form lists them too.
  it('lists the tools of an external agent', async () => {
    serve({ '/agent-tools/options': [], '/tool-configs': [] });

    await render({ ...agent(true), kind: 'external' });
    await waitForText(teams.agents.toolsHint);

    assert.ok(document.body.textContent?.includes(teams.agents.toolsHint));
  });

  it('lists only the tools turned on for the agent', async () => {
    const issue = configuredTool(1, 'GitHub Comment Issue');
    serve({
      '/agent-tools/options': [issue, configuredTool(2, 'GitHub Create Issue')],
      '/tool-configs': [issue],
    });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText(teams.agents.turnedOn);

    const text = document.body.textContent ?? '';
    assert.ok(text.includes('GitHub Comment Issue'));
    assert.ok(!text.includes('GitHub Create Issue'));
  });

  it('waits for existing tool links before offering a replacement', async () => {
    const issue = configuredTool(1, 'GitHub Comment Issue');
    const routes: Record<string, unknown> = { '/agent-tools/options': [issue] };
    serve(routes);
    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText(teams.agents.toolsLoadFailed);
    assert.ok(document.body.textContent?.includes(teams.agents.toolsLoadFailed));
    assert.ok(!document.body.textContent?.includes(teams.agents.chooseTools));

    routes['/tool-configs'] = [issue];
    await openSection(teams.agents.tryAgain);
    await waitForText('GitHub Comment Issue');
    assert.ok(byLabel('Turn off GitHub Comment Issue'));
  });

  it('keeps a later tool toggle across a slow save and only sends each edit once', async () => {
    const tools = [
      configuredTool(1, 'GitHub Comment Issue'),
      configuredTool(2, 'GitHub Create Issue'),
    ];
    const update = Promise.withResolvers<AiAgent>();
    const routes = {
      '/agent-tools/options': tools,
      '/tool-configs': tools,
      '/ai-agents/4': update.promise,
    };
    const writes = serve(routes);
    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await openSection(teams.agents.chooseTools);
    await waitForText(teams.agents.selectAll);

    await act(async () => byLabel('Clear all in github · Itsaplan')?.click());
    assert.ok(!byLabel('Turn off GitHub Comment Issue'));
    await act(async () => saveButton()?.click());
    await act(async () => byLabel('Select all in github · Itsaplan')?.click());
    assert.ok(byLabel('Turn off GitHub Comment Issue'));
    routes['/tool-configs'] = [];
    await act(async () => update.resolve(agent(true)));
    await waitForText(teams.agents.save);
    assert.ok(byLabel('Turn off GitHub Comment Issue'));

    routes['/tool-configs'] = tools;
    await act(async () => saveButton()?.click());
    await waitForText(teams.agents.save);
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.filter((write) => write.method === 'PUT').map((write) => write.body),
      [{ agentToolIds: [] }, { agentToolIds: [1, 2] }],
    );
  });

  it('turns off every tool of an account once it is confirmed', async () => {
    const tools = [
      configuredTool(1, 'GitHub Comment Issue'),
      configuredTool(2, 'GitHub Create Issue'),
    ];
    serve({ '/agent-tools/options': tools, '/tool-configs': tools });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText('GitHub Create Issue');
    await act(async () => byLabel('Turn off all in github · Itsaplan')?.click());
    assert.ok(byLabel('Turn off GitHub Create Issue'));

    await waitForText(teams.agents.turnOffConfirmHint);
    const confirm = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === teams.agents.turnOffAction,
    );
    await act(async () => confirm?.click());

    const text = document.body.textContent ?? '';
    assert.ok(!text.includes('GitHub Comment Issue'));
    assert.ok(!text.includes('GitHub Create Issue'));
  });

  it("offers the rest of an account's tools from its last chip", async () => {
    const issue = configuredTool(1, 'GitHub Comment Issue');
    serve({
      '/agent-tools/options': [issue, configuredTool(2, 'GitHub Create Issue')],
      '/tool-configs': [issue],
    });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText('GitHub Comment Issue');
    const more = byLabel('1 more in github · Itsaplan');
    assert.equal(more?.textContent, '1');

    await act(async () => more?.click());
    await waitForText('GitHub Create Issue');
    assert.ok(document.body.textContent?.includes('GitHub Create Issue'));
  });

  it('keeps apart two accounts that share a label', async () => {
    const tools = [
      configuredTool(1, 'GitHub Comment Issue'),
      { ...configuredTool(2, 'GitHub Comment Issue'), credentialId: 4 },
    ];
    serve({ '/agent-tools/options': tools, '/tool-configs': tools });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText('GitHub Comment Issue');

    const groups = document.querySelectorAll(
      'button[aria-label="Turn off all in github · Itsaplan"]',
    );
    assert.equal(groups.length, 2);
  });

  it('says once, under the account, why its tools do not work', async () => {
    const tools = [
      { ...configuredTool(1, 'GitHub Comment Issue'), supported: false },
      { ...configuredTool(2, 'GitHub Create Issue'), supported: false },
    ];
    serve({ '/agent-tools/options': tools, '/tool-configs': tools });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText('GitHub Create Issue');

    const text = document.body.textContent ?? '';
    assert.equal(text.split(teams.tools.unavailable).length - 1, 1);
  });

  it("turns on every tool of an account from the picker's group", async () => {
    const issue = configuredTool(1, 'GitHub Comment Issue');
    serve({
      '/agent-tools/options': [issue, configuredTool(2, 'GitHub Create Issue')],
      '/tool-configs': [issue],
    });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await openSection(teams.agents.chooseTools);
    await waitForText(teams.agents.selectAll);
    await act(async () => byLabel('Select all in github · Itsaplan')?.click());

    assert.ok(byLabel('Turn off GitHub Create Issue'));
    assert.ok(byLabel('Clear all in github · Itsaplan'));
  });

  it('offers adding a tool when the team has none', async () => {
    serve({ '/agent-tools/options': [], '/tool-configs': [] });

    await render(agent(true));
    await openSection(teams.agents.toolsHint);
    await waitForText(teams.tools.empty);

    assert.ok(document.body.textContent?.includes(teams.agents.addFromCatalog));
  });

  it('lists only the skills turned on for the agent', async () => {
    const triage = skill(1, 'Triage');
    serve({ '/agent-skills/options': [triage, skill(2, 'Release notes')], '/4/skills': [triage] });

    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await waitForText(teams.agents.turnedOn);

    const text = document.body.textContent ?? '';
    assert.ok(text.includes('Triage'));
    assert.ok(!text.includes('Release notes'));
  });

  it('keeps focus on the agent name when the inline instructions editor starts', async () => {
    serve({});
    await render(agent(true));
    const editor = document.querySelector('[contenteditable="true"]');
    assert.ok(editor);
    // Tiptap schedules focus in the animation frame after its create event.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    assert.equal(document.activeElement?.id, 'agent-name');
  });

  it('blocks a team skill with the name of a workspace skill', async () => {
    const own = skill(1, 'Triage');
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    const writes = serve({
      '/agent-skills/options': [own, skill(2, 'Release notes'), shared],
      '/4/skills': [],
      '/ai-agents/4': agent(true),
    });
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const boxes = () =>
      [...document.querySelectorAll('label')]
        .filter((label) => label.textContent === 'Triage')
        .map((label) => label.querySelector<HTMLButtonElement>('[role="checkbox"]')!);
    const states = () => boxes().map((box) => [box.ariaChecked, box.ariaDisabled]);
    assert.deepEqual(states(), [
      ['false', 'true'],
      ['false', null],
    ]);
    await act(async () => boxes()[0].click());
    assert.equal(boxes()[0].ariaChecked, 'false');
    await act(async () => boxes()[0].focus());
    await waitForText(teams.skills.sharedGoesFirst);
    assert.ok(document.body.textContent?.includes(teams.skills.sharedGoesFirst));

    await openSection(teams.agents.selectAll);
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.filter((write) => write.method === 'PUT').map((write) => write.body),
      [{ skillIds: [2, 9], previousSkillIds: [] }],
    );
  });

  it('swaps a team skill that is on with the workspace skill of its name, both ways', async () => {
    const own = skill(1, 'Triage');
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    const writes = serve({
      '/agent-skills/options': [own, shared],
      '/4/skills': [own],
      '/ai-agents/4': agent(true),
    });
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const boxes = () =>
      [...document.querySelectorAll('label')]
        .filter((label) => label.textContent === 'Triage')
        .map((label) => label.querySelector<HTMLButtonElement>('[role="checkbox"]')!);
    const checked = () => boxes().map((box) => box.ariaChecked);
    assert.deepEqual(checked(), ['true', 'false']);
    await act(async () => boxes()[1].click());
    assert.deepEqual(checked(), ['false', 'true']);
    await act(async () => boxes()[0].click());
    assert.deepEqual(checked(), ['true', 'false']);
    await act(async () => boxes()[1].click());
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.filter((write) => write.method === 'PUT').map((write) => write.body),
      [{ skillIds: [9], previousSkillIds: [1] }],
    );
  });

  it('turns to editing the created agent when its skills are refused', async () => {
    serve({ '/agent-skills/options': [skill(1, 'Triage')] });
    const read = globalThis.fetch;
    let optionReads = 0;
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: async (input: string, init?: RequestInit) => {
        if (String(input).endsWith('/agent-skills/options')) optionReads++;
        if (init?.method === 'PUT') return Response.json({ error: 'Taken' }, { status: 409 });
        if (init?.method === 'POST') return Response.json({ agent: agent(true), apiKey: null });
        return read(input, init);
      },
    });
    const created: number[] = [];
    await render(null, true, undefined, (row) => created.push(row.id));
    await openSection(teams.agents.kindHint.internal);
    await openSection(teams.agents.skillsHint);
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const choice = [...document.querySelectorAll('label')].find((l) => l.textContent === 'Triage');
    await act(async () => choice!.querySelector<HTMLButtonElement>('[role="checkbox"]')!.click());
    const setValue = Object.getOwnPropertyDescriptor(
      dom.window.HTMLInputElement.prototype,
      'value',
    )!.set!;
    const name = document.querySelector<HTMLInputElement>('form input')!;
    await act(async () => {
      setValue.call(name, 'Helper');
      name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(
      document.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled,
      false,
    );
    const before = optionReads;
    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(),
    );
    for (let i = 0; i < 20 && optionReads === before; i++) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    assert.deepEqual(created, [4]);
    assert.equal(optionReads, before + 1);
  });

  it('keeps the dialog of a new skill open while the links are read again', async () => {
    serve({ '/agent-skills/options': [skill(2, 'Other')], '/4/skills': [] });
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    await openSection(teams.skills.createForTeam);
    const editor = () => document.querySelector('[role="dialog"] textarea');
    const opened = editor();
    assert.ok(opened);

    const { onlineManager } = await import('@tanstack/react-query');
    const answer = globalThis.fetch;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: (input: string, init?: RequestInit) => held.then(() => answer(input, init)),
    });
    await act(async () => onlineManager.setOnline(false));
    await act(async () => onlineManager.setOnline(true));
    assert.equal(editor(), opened);
    await act(async () => release());
    assert.equal(editor(), opened);
  });

  it('distinguishes a workspace skill from a team skill with the same name', async () => {
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    serve({ '/agent-skills/options': [skill(1, 'Triage'), shared], '/4/skills': [shared] });

    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await waitForText(teams.workspace.settingsGroups.workspace);
    assert.ok(document.body.textContent?.includes(teams.workspace.settingsGroups.workspace));

    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const choices = Array.from(document.querySelectorAll('label')).filter(
      (label) => label.textContent === 'Triage',
    );
    assert.deepEqual(
      choices.map((item) => item.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')),
      ['false', 'true'],
    );
  });

  for (const role of [null, 'admin']) {
    it(`says that the workspace shares no skills to ${role ?? 'a member'}`, async () => {
      serve({
        '/agent-skills/options': [skill(1, 'Triage')],
        '/4/skills': [],
        '/workspaces': [{ id: 1, role }],
      });

      await render(agent(true));
      await openSection(teams.agents.skillsHint);
      await openSection(teams.agents.chooseSkills);
      await waitForText(teams.skills.sharedEmpty);

      const text = document.body.textContent ?? '';
      assert.ok(text.includes(teams.workspace.settingsGroups.workspace));
      assert.ok(text.includes(teams.skills.sharedEmpty));
      assert.equal(text.includes(teams.skills.sharedManagers), role === null);
      assert.equal(text.includes(teams.skills.createForWorkspace), role === 'admin');
    });
  }

  it('waits for refreshed links before adding a skill and preserves shared links', async () => {
    const local = skill(1, 'Release notes');
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    let resolveLinks!: (skills: AgentSkill[]) => void;
    const links = new Promise<AgentSkill[]>((resolve) => {
      resolveLinks = resolve;
    });
    const writes = serve({
      '/agent-skills/options': [local, shared],
      '/4/skills': links,
      '/tool-configs': [configuredTool(7, 'GitHub Comment Issue')],
      '/ai-agents/4': agent(true),
    });

    await render(agent(true), true, [local]);
    await openSection(teams.agents.skillsHint);
    assert.ok(!document.body.textContent?.includes(teams.agents.chooseSkills));
    await act(async () => resolveLinks([shared]));
    await waitForText('Triage');
    assert.ok(byLabel('Turn off Triage'));
    assert.ok(!byLabel('Turn off Release notes'));
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const choice = [...document.querySelectorAll('label')].find(
      (label) => label.textContent === local.name,
    );
    await act(async () => choice?.querySelector<HTMLButtonElement>('[role="checkbox"]')?.click());
    assert.ok(byLabel('Turn off Release notes'));
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.filter((write) => write.method === 'PUT').map((write) => write.body),
      [{ skillIds: [9, 1], previousSkillIds: [9] }],
    );
  });

  it('keeps a later toggle and a new shared link across a slow save', async () => {
    const local = skill(1, 'Release notes');
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    const update = Promise.withResolvers<AiAgent>();
    const routes = {
      '/agent-skills/options': [local, shared],
      '/4/skills': [local],
      '/ai-agents/4': update.promise,
    };
    const writes = serve(routes);
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await openSection(teams.agents.chooseSkills);
    await waitForText(teams.agents.selectAll);
    const toggle = async () => {
      const choice = [...document.querySelectorAll('label')].find(
        (label) => label.textContent === local.name,
      );
      await act(async () => choice?.querySelector<HTMLButtonElement>('[role="checkbox"]')?.click());
    };

    await toggle();
    assert.ok(!byLabel('Turn off Release notes'));
    await act(async () => saveButton()?.click());
    assert.equal(writes[0]?.method, 'PATCH');
    await toggle();
    assert.ok(byLabel('Turn off Release notes'));

    // Another editor linked Triage while the first save was removing Release notes.
    routes['/4/skills'] = [shared];
    await act(async () => update.resolve(agent(true)));
    await waitForText(teams.agents.save);
    assert.ok(byLabel('Turn off Triage'));
    assert.ok(byLabel('Turn off Release notes'));
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.filter((write) => write.method === 'PUT').map((write) => write.body),
      [
        { skillIds: [], previousSkillIds: [1] },
        { skillIds: [9, 1], previousSkillIds: [9] },
      ],
    );
  });

  it('does not replace links on an unrelated save, even after they have loaded', async () => {
    const shared = { ...skill(9, 'Triage'), teamId: null, workspaceId: 1 };
    const writes = serve({
      '/agent-skills/options': [shared],
      '/4/skills': [shared],
      '/ai-agents/4': agent(true),
    });
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await waitForText('Triage');
    assert.ok(byLabel('Turn off Triage'));
    await act(async () => saveButton()?.click());
    assert.deepEqual(
      writes.map((write) => write.method),
      ['PATCH'],
    );
  });

  it('offers retry instead of an empty selection if linked skills fail to load', async () => {
    const triage = skill(1, 'Triage');
    const routes: Record<string, unknown> = { '/agent-skills/options': [triage] };
    serve(routes);
    await render(agent(true));
    await openSection(teams.agents.skillsHint);
    await waitForText(teams.agents.skillsLoadFailed);
    assert.ok(document.body.textContent?.includes(teams.agents.skillsLoadFailed));
    assert.ok(!document.body.textContent?.includes(teams.agents.chooseSkills));
    routes['/4/skills'] = [triage];
    await openSection(teams.agents.tryAgain);
    await waitForText('Triage');
    assert.ok(byLabel('Turn off Triage'));
  });

  it('hides the skill picker for viewers who cannot save the agent', async () => {
    serve({
      '/agent-skills/options': [],
      '/4/skills': [],
      '/agent-tools/options': [],
      '/tool-configs': [],
    });
    await render(agent(false));
    await waitForText(teams.agents.toolsHint);
    assert.ok(document.body.textContent?.includes(teams.agents.toolsHint));
    assert.ok(!document.body.textContent?.includes(teams.agents.skillsHint));
  });

  it('keeps the action groups folded until one is opened', async () => {
    serve({
      '/ai-agents/tools': [
        action('create_issue', 'Create issues', false),
        action('search_issues', 'Search issues', true),
      ],
    });

    await render(agent(true));
    await openSection(teams.agents.actionsHint);
    await waitForText(teams.agents.summaryReadOnly);

    assert.ok(!document.body.textContent?.includes('Create issues'));
    await openSection(teams.agents.summaryReadOnly);
    await waitForText('Create issues');
    assert.ok(document.body.textContent?.includes('Create issues'));
  });

  it("marks an edition's locked action and lets it be turned off only", async () => {
    serve({
      '/ai-agents/tools': [
        { ...action('run_flow', 'Run flows', false), group: 'automation', locked: true },
        { ...action('list_flows', 'Read flows', false), group: 'automation', locked: true },
      ],
    });

    await render({ ...agent(true), tools: ['run_flow'] });
    await openSection(teams.agents.actionsHint);
    await waitForText(teams.tools.locked);
    assert.ok(document.body.textContent?.includes(teams.agents.summaryNone));
    assert.ok(!document.body.textContent?.includes(teams.agents.alwaysOn));

    await openSection('automation');
    await waitForText('Run flows');
    const box = (label: string) =>
      [...document.querySelectorAll('label')]
        .find((row) => row.textContent?.includes(label))
        ?.querySelector('button[role="checkbox"]');
    assert.equal(box('Run flows')?.hasAttribute('disabled'), false);
    assert.equal(box('Read flows')?.hasAttribute('disabled'), true);
  });

  it('lists only the projects the agent works in', async () => {
    serve({
      '/projects/options': [
        { id: 1, key: 'MKT', ref: 'MKT', name: 'Marketing', mcpEnabled: false },
        { id: 2, key: 'OPS', ref: 'OPS', name: 'Operations', mcpEnabled: false },
      ],
    });

    await render(agent(true));
    await openSection(teams.agents.projectsHint);
    await waitForText(teams.agents.worksIn);

    const text = document.body.textContent ?? '';
    assert.ok(text.includes('Marketing'));
    assert.ok(!text.includes('Operations'));
  });

  it('shows the projects of a new agent, which starts in the only one of its team', async () => {
    serve({
      '/projects/options': [
        { id: 1, key: 'MKT', ref: 'MKT', name: 'Marketing', mcpEnabled: false },
      ],
    });

    await render(null);
    await waitForText(teams.agents.worksIn);

    assert.ok(document.body.textContent?.includes('Marketing'));
  });

  it('leaves the choice to the person when the team has several projects', async () => {
    serve({
      '/projects/options': [
        { id: 1, key: 'MKT', ref: 'MKT', name: 'Marketing', mcpEnabled: false },
        { id: 2, key: 'OPS', ref: 'OPS', name: 'Operations', mcpEnabled: false },
      ],
    });

    await render(null);
    await waitForText(teams.agents.noProjectsOn);

    assert.ok(!document.body.textContent?.includes('Marketing'));
  });
});

function configuredTool(id: number, label: string): ConfiguredTool {
  return {
    id,
    teamId: 1,
    toolKey: `github_${id}`,
    credentialId: 3,
    integrationKey: 'github',
    credentialLabel: 'Itsaplan',
    label,
    description: null,
    source: null,
    supported: true,
    createdAt: new Date(0).toISOString(),
  };
}

function action(key: string, label: string, always: boolean): AgentTool {
  return { key, group: 'issues', label, description: label, always };
}

function skill(id: number, name: string): AgentSkill {
  return {
    id,
    teamId: 1,
    workspaceId: null,
    name,
    description: '',
    source: 'inline',
    sourceUrl: null,
    files: [],
    createdAt: new Date(0).toISOString(),
  };
}

// The team, and each route whose path ends with a key of `routes`; every other route refuses.
function serve(routes: Record<string, unknown>) {
  const writes: { method: string; body: unknown }[] = [];
  const all = { read: true, create: true, edit: true, delete: true };
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET')
        writes.push({ method: init.method, body: JSON.parse(String(init.body)) });
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      if (path.endsWith('/teams/1')) {
        return Response.json({
          id: 1,
          workspaceId: 1,
          name: 'Team',
          permissions: { ai_agents: all, agent_skills: all, agent_tools: all, integrations: all },
        });
      }
      const route = Object.keys(routes).find((suffix) => path.endsWith(suffix));
      if (route) return Response.json(await routes[route]);
      return Response.json({ error: 'Access denied' }, { status: 403 });
    },
  });
  return writes;
}

// The form's sections and its action groups start closed; each opens from the button that
// holds `text`: a section's hint, a group's summary.
async function openSection(text: string) {
  await waitForText(text);
  const header = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(text),
  );
  await act(async () => header?.click());
}

const byLabel = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

async function waitForText(text: string) {
  for (let i = 0; i < 20 && !document.body.textContent?.includes(text); i++) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  }
}
