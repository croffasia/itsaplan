import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { HomeDashboard } from '@/lib/api/endpoints/homeDashboards';
import type { Project } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import dashboards from '../../../../../messages/en/dashboards.json';
import HomeDashboardNoProjects from './HomeDashboardNoProjects';

const dashboard = { id: 1, teamIds: [10], projectIds: [] } as unknown as HomeDashboard;

const project = (fields: Partial<Project>) =>
  ({ id: 1, teamId: 10, archivedAt: null, ...fields }) as Project;

function markup(projects: Project[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(qk.projects, projects);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, dashboards }}>
        <HomeDashboardNoProjects dashboard={dashboard} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

it('does not call a team with no projects yet a missing permission', () => {
  for (const projects of [[], [project({ archivedAt: '2026-01-01T00:00:00Z' })]]) {
    const html = markup(projects);
    assert.ok(html.includes(dashboards.home.noSourceProjectsDescription));
    assert.ok(!html.includes(dashboards.home.noProjectsDescription));
  }
});

it('names the missing permission when the dashboard holds projects', () => {
  const html = markup([project({})]);
  assert.ok(html.includes(dashboards.home.noProjectsDescription));
  assert.ok(!html.includes(dashboards.home.noSourceProjectsDescription));
});
