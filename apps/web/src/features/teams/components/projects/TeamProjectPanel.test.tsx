import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Permissions } from '@/lib/api/endpoints/roles';
import type { TeamProject, TeamProjectDetail } from '@/lib/api/endpoints/teams';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import members from '../../../../../messages/en/members.json';
import projects from '../../../../../messages/en/projects.json';
import teams from '../../../../../messages/en/teams.json';

type SessionSnapshot = ReturnType<(typeof import('@/lib/auth-client'))['useSession']>;
// Loading the test helper without Bun's globals preserves the web app's fetch type.
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    method: string,
  ) => {
    mockImplementation: (implementation: () => SessionSnapshot) => { mockRestore: () => void };
  };
};

let restoreSession: () => void;

beforeEach(async () => {
  const auth = await import('@/lib/auth-client');
  const sessionSpy = spyOn(auth, 'useSession').mockImplementation(
    () =>
      ({
        data: { user: { id: 'me' } },
        isPending: false,
        error: null,
        refetch: async () => {},
      }) as never,
  );
  restoreSession = () => sessionSpy.mockRestore();
});

afterEach(() => restoreSession());

// The panel a manager of the team opens, who is also a plain member of the project.
async function render(archivedAt: string | null) {
  const { default: TeamProjectPanel } = await import('./TeamProjectPanel');
  const project: TeamProject = {
    id: 5,
    key: 'MKT',
    ref: 'ops.MKT',
    name: 'Marketing',
    description: '',
    mcpEnabled: false,
    memberCount: 2,
    owners: [{ userId: 'other', name: 'Other', image: null }],
    isMember: true,
    archivedAt,
    createdAt: new Date(0).toISOString(),
  };
  const detail: TeamProjectDetail = {
    lastActivityAt: null,
    stats: null,
    viewer: { role: 'member', via: 'member', source: 'invite', permissions: {} as Permissions },
  };
  const client = new QueryClient();
  client.setQueryData(qk.teamProject(1, project.id), detail);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={{ common, members, projects, teams }}
        timeZone="UTC"
      >
        <TeamProjectPanel
          teamId={1}
          teamName="Ops"
          teamImage={null}
          teamRole="manager"
          project={project}
          onClose={() => {}}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const labels = [...JSDOM.fragment(html).querySelectorAll('button[aria-label]')].map((button) =>
    button.getAttribute('aria-label'),
  );
  return (label: string) => labels.includes(label);
}

it('offers on an archived project only what the API still accepts', async () => {
  const has = await render(new Date(0).toISOString());
  assert.equal(has(projects.editAction), false);
  assert.equal(has(projects.leaveAction), false);
  assert.equal(has(members.add.action), false);
  assert.ok(has(projects.copyAction));
  assert.ok(has(projects.restoreAction));
});

it('offers editing, leaving and adding members on an active project', async () => {
  const has = await render(null);
  assert.ok(has(projects.editAction));
  assert.ok(has(projects.leaveAction));
  assert.ok(has(members.add.action));
  assert.ok(has(projects.archiveAction));
});
