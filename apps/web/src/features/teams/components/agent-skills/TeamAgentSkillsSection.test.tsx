import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AgentSkill, SkillCopy } from '@/lib/api/endpoints/agentSkills';
import type { WorkspaceRole } from '@/lib/api/endpoints/workspaces';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

const skill = (id: number, name: string, workspaceId: number | null): AgentSkill => ({
  id,
  teamId: workspaceId == null ? 1 : null,
  workspaceId,
  name,
  description: '',
  source: 'inline',
  sourceUrl: null,
  files: [],
  createdAt: '2026-01-01T00:00:00Z',
});
const own = skill(1, 'Release notes', null);
const shared = skill(2, 'Triage', 7);

// The team's skill, one with its text under another name, and one with its name and another text.
const copy = { deletable: true, movedAgents: 0, changedAgents: 0, losingAgents: 0 };
const inWorkspace = { ...copy, teamId: null, workspaceId: 7, teamName: null };
const ownCopy = { ...copy, teamId: 1, workspaceId: null, teamName: 'Ops', id: 1, movedAgents: 2 };
const copies: SkillCopy[] = [
  { ...ownCopy, name: 'Release notes', sameContent: true },
  { ...inWorkspace, id: 3, name: 'Release notes', sameContent: false, losingAgents: 3 },
  { ...inWorkspace, id: 2, name: 'Triage', sameContent: true },
];

// Opens the Workspace tab of the team's library and gives back the page.
async function workspaceTab(
  role: WorkspaceRole | null,
  check: (page: HTMLElement) => void,
  // What to do on the Team tab first.
  onTeamTab?: () => Promise<void>,
) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.assign(window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  const globals = {
    window,
    document: window.document,
    DocumentFragment: window.DocumentFragment,
    navigator: window.navigator,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    // An open menu measures its button; jsdom has no ResizeObserver.
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    HTMLFormElement: window.HTMLFormElement,
    MutationObserver: window.MutationObserver,
    NodeFilter: window.NodeFilter,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async () => Response.json({ error: 'Unexpected request' }, { status: 500 }),
  };
  const originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const all = { read: true, create: true, edit: true, delete: true };
  const team = {
    id: 1,
    name: 'Ops',
    image: null,
    workspaceId: 7,
    workspaceSlug: 'studio',
    skillCount: 1,
  };
  const page = (scope: string) => ({ scope, search: undefined, sources: undefined });
  const seed = (key: readonly unknown[], data: unknown) => {
    client.setQueryDefaults(key, { staleTime: Infinity });
    client.setQueryData(key, data);
  };
  seed(qk.teams, [team]);
  seed(qk.team(1), { ...team, permissions: { agent_skills: all } });
  seed(qk.workspaces, [{ id: 7, name: 'Studio', slug: 'studio', role }]);
  seed(qk.agentSkillOptions(1), [own, shared]);
  for (const [scope, item] of [
    ['team', own],
    ['workspace', shared],
  ] as const) {
    const params = { ...page(scope), page: 1, pageSize: 10 };
    const items = [{ ...item, copies: copies.filter((one) => one.id !== 3 || item === own) }];
    seed(qk.agentSkillPage({ teamId: 1 }, params), { items, total: 1 });
  }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  try {
    const { default: TeamAgentSkillsSection } = await import('./TeamAgentSkillsSection');
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
            <TeamAgentSkillsSection teamId={1} />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
    assert.ok(document.querySelector('[aria-label="Edit Release notes"]'));
    assert.ok(document.body.textContent?.includes('Duplicate in the workspace: Triage'));
    assert.ok(document.body.textContent?.includes(teams.skills.sameNameInWorkspace));
    await onTeamTab?.();
    const tab = [...document.querySelectorAll('[role="tab"]')].find((one) =>
      one.textContent?.includes(teams.workspace.settingsGroups.workspace),
    )!;
    await act(async () => {
      tab.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 }));
    });
    check(document.body);
  } finally {
    act(() => root.unmount());
    client.clear();
    window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

it('lists the shared skills of the workspace for reading only', async () => {
  await workspaceTab(null, (page) => {
    assert.ok(page.textContent?.includes('Triage'));
    assert.equal(page.querySelector('[aria-label$="Release notes"]'), null);
    assert.ok(page.textContent?.includes('Duplicate in the team: Release notes'));
    assert.ok(!page.textContent?.includes(teams.skills.sameNameInTeam));
    assert.ok(page.querySelector('[aria-label="View Triage"]'));
    assert.equal(page.querySelector('[aria-label="Edit Triage"]'), null);
    assert.equal(page.querySelector('[aria-label="Delete Triage"]'), null);
    assert.equal(page.querySelector(`[aria-label="${teams.skills.newSkill}"]`), null);
    assert.ok(page.textContent?.includes(teams.skills.sharedManagers));
  });
});

it('lets a workspace manager add a shared skill there and leads to the library', async () => {
  await workspaceTab('admin', (page) => {
    assert.equal(page.querySelector('[aria-label="Delete Triage"]'), null);
    assert.ok(page.querySelector(`[aria-label="${teams.skills.newSkill}"]`));
    assert.ok(page.querySelector('a[href="/studio/settings/agent-skills"]'));
    assert.ok(!page.textContent?.includes(teams.skills.sharedManagers));
  });
});

it('asks which copy of a duplicate to delete and says whose it is', async () => {
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  const choose = async (index: number) => {
    const button = document.querySelector('[aria-label="Delete Release notes"]')!;
    await act(async () => {
      button.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settle();
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    assert.deepEqual(
      items.map((one) => one.textContent),
      [
        'Delete in the Ops team',
        teams.skills.deleteInWorkspace,
        `${teams.skills.deleteInWorkspace}Triage`,
      ],
    );
    await act(async () => items[index].click());
    await settle();
    const dialog = document.querySelector('[role="dialog"]')!;
    const shown = [dialog.querySelector('header')!.textContent!, dialog.textContent!];
    const cancel = [...dialog.querySelectorAll('button')].find(
      (one) => one.textContent === common.cancel,
    )!;
    await act(async () => cancel.click());
    await settle();
    return shown;
  };
  await workspaceTab(
    'owner',
    () => {},
    async () => {
      const [place, text] = await choose(0);
      assert.ok(place.includes('Ops'));
      assert.ok(text.includes('Release notes will be deleted from the Ops team.'));
      assert.ok(text.includes('2 agents will switch to the copy with the same text.'));
      assert.ok(!text.includes(teams.skills.textDiffers));

      const [sharedPlace, sharedText] = await choose(1);
      assert.ok(sharedPlace.includes('Studio'));
      assert.ok(sharedText.includes('Release notes will be deleted from the workspace.'));
      assert.ok(sharedText.includes(teams.skills.textDiffers));
      assert.ok(sharedText.includes('3 agents will lose this skill'));
    },
  );
});
