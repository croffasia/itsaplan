import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathParamsContext,
  PathnameContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import type { WorkspaceRole } from '@/lib/api/endpoints/workspaces';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import nav from '../../../../../messages/en/nav.json';
import sections from '../../../../../messages/en/sections.json';
import WorkspaceLayout from '../../WorkspaceLayout';
import WorkspaceAgentSkillsSection from './WorkspaceAgentSkillsSection';

function page(role: WorkspaceRole | null, locked = false) {
  const client = new QueryClient();
  client.setQueryData(qk.workspaces, [{ id: 1, slug: 'studio', role, locked }]);
  client.setQueryData(qk.teams, []);
  const params = { page: 1, pageSize: 10 };
  const skill = {
    id: 3,
    name: 'Shared triage',
    description: 'Sort new issues',
    source: 'inline',
    files: [],
    copies: [
      { id: 3, name: 'Shared triage', teamId: null, sameContent: true, deletable: true },
      { id: 4, name: 'Shared triage', teamId: 1, sameContent: true },
      { id: 5, name: 'Shared triage', teamId: 2, sameContent: true },
      { id: 6, name: 'Shared triage', teamId: 3, sameContent: false },
    ],
  };
  client.setQueryData(qk.agentSkillPage({ workspaceId: 1 }, params), { items: [skill], total: 1 });
  client.setQueryData(qk.agentSkillPage({ teamId: 1 }, params), { items: [], total: 0 });
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={{} as never}>
      <PathParamsContext.Provider value={{ workspaceSlug: 'studio' }}>
        <PathnameContext.Provider value="/studio/settings/agent-skills">
          <NextIntlClientProvider
            locale="en"
            messages={{ common, teams, nav, sections }}
            timeZone="UTC"
          >
            <QueryClientProvider client={client}>
              <WorkspaceLayout>
                <WorkspaceAgentSkillsSection workspaceId={1} />
              </WorkspaceLayout>
            </QueryClientProvider>
          </NextIntlClientProvider>
        </PathnameContext.Provider>
      </PathParamsContext.Provider>
    </AppRouterContext.Provider>,
  );
}

it('shows the shared library to the workspace owner and admins only', () => {
  for (const role of ['owner', 'admin'] as const) {
    const html = page(role);
    assert.ok(html.includes('href="/studio/settings/agent-skills"'));
    assert.ok(html.includes(teams.skills.newSkill));
    assert.ok(html.includes('Edit Shared triage'));
    assert.ok(html.includes('Duplicate in 2 teams'));
    assert.ok(html.includes('Same name in 1 team, different text'));
    assert.ok(html.includes('Delete Shared triage'));
  }
  for (const html of [page(null), page('owner', true)]) {
    assert.ok(!html.includes('Shared triage'));
    assert.ok(!html.includes(teams.skills.newSkill));
  }
});
