import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { listWorkspaceMembers } from '@/lib/api/endpoints/workspaces';
import { qk } from './queryKeys';
import { useRemoveTeamMember } from './teams.service';
import { useAddWorkspaceMemberTeam, useRemoveWorkspaceAdmin } from './workspaces.service';

it('searches one workspace page and sends only the selected teams on a move', async () => {
  const client = new QueryClient();
  const params = { page: 2, pageSize: 10, search: 'max+dev@example.org' };
  const requests: { url: URL; method: string; body?: string }[] = [];
  const original = globalThis.fetch;
  let save: ReturnType<typeof useAddWorkspaceMemberTeam>['mutateAsync'];
  function Harness() {
    save = useAddWorkspaceMemberTeam(5).mutateAsync;
    return null;
  }

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: new URL(String(input)),
        method: init?.method ?? 'GET',
        body: init?.body as string,
      });
      return init?.method === 'POST'
        ? new Response(null, { status: 204 })
        : Response.json({ items: [], total: 0, page: 2, pageSize: 10 });
    }) as typeof fetch;
    await listWorkspaceMembers(5, params);
    const query = requests[0]!.url;
    assert.equal(query.pathname, '/workspaces/5/members');
    assert.equal(query.searchParams.get('search'), params.search);
    assert.equal(query.searchParams.get('page'), '2');
    assert.equal(query.searchParams.get('pageSize'), '10');

    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
    const keys = [
      qk.workspaceMembers(5, params),
      qk.team(1),
      qk.team(2),
      qk.memberCandidates('ops.MKT'),
    ];
    for (const key of keys) client.setQueryData(key, []);
    await save!({ userId: 'user+1', teamId: 2 });
    assert.equal(requests[1]!.url.pathname, '/workspaces/5/members/user%2B1/teams');
    assert.equal(requests[1]!.method, 'POST');
    assert.deepEqual(JSON.parse(requests[1]!.body!), { teamId: 2 });
    assert.deepEqual(
      keys.map((key) => client.getQueryState(key)?.isInvalidated),
      [true, false, true, true],
    );

    await save!({ userId: 'user+1', teamId: 2, fromTeamId: 1 });
    assert.deepEqual(JSON.parse(requests[2]!.body!), { teamId: 2, fromTeamId: 1 });
    assert.ok(client.getQueryState(qk.team(1))?.isInvalidated);
  } finally {
    globalThis.fetch = original;
    client.clear();
  }
});

it('refreshes the directory and admin candidates after losing a last membership', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } });
  const original = globalThis.fetch;
  let removeAdmin: ReturnType<typeof useRemoveWorkspaceAdmin>['mutateAsync'];
  let removeMember: ReturnType<typeof useRemoveTeamMember>['mutateAsync'];
  function Harness() {
    removeAdmin = useRemoveWorkspaceAdmin(5).mutateAsync;
    removeMember = useRemoveTeamMember(1, 5).mutateAsync;
    return null;
  }

  try {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );

    const directory = qk.workspaceMembers(5, { page: 2, search: 'Alex' });
    const otherDirectory = qk.workspaceMembers(6, { page: 1 });
    const candidates = qk.workspaceManagerCandidates(5, 'Alex');
    const otherCandidates = qk.workspaceManagerCandidates(6, 'Alex');
    const read = (queryKey: readonly unknown[]) =>
      client.fetchQuery({ queryKey, queryFn: async () => [] });
    for (const key of [directory, otherDirectory]) client.setQueryData(key, ['admin']);
    await removeAdmin!('admin');
    assert.deepEqual(await read(directory), []);
    assert.deepEqual(await read(otherDirectory), ['admin']);

    for (const key of [candidates, otherCandidates]) client.setQueryData(key, ['member']);
    await removeMember!('member');
    assert.deepEqual(await read(candidates), []);
    assert.deepEqual(await read(otherCandidates), ['member']);
  } finally {
    globalThis.fetch = original;
    client.clear();
  }
});
