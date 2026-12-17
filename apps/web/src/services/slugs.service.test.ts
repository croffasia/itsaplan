import assert from 'node:assert/strict';
import { it } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { qk } from '@/services/queryKeys';
import { releaseCachedSlug } from './slugs.service';

it('clears the taken slug as the previous slug of every cached team and workspace', () => {
  const qc = new QueryClient();
  qc.setQueryData(qk.teams, [
    { id: 1, slug: 'ops-new', previousSlug: 'ops' },
    { id: 2, slug: 'mkt', previousSlug: 'growth' },
  ] as Team[]);
  qc.setQueryData(qk.workspaces, [
    { id: 1, slug: 'acme', previousSlug: 'ops' },
  ] as WorkspaceSummary[]);

  releaseCachedSlug(qc, 'ops');

  assert.deepEqual(
    qc.getQueryData<Team[]>(qk.teams)?.map((team) => team.previousSlug),
    [null, 'growth'],
  );
  assert.equal(qc.getQueryData<WorkspaceSummary[]>(qk.workspaces)?.[0].previousSlug, null);
});
