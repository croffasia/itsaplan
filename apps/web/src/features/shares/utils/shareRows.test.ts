import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { ProjectShares } from '@/lib/api/endpoints/share';
import { shareRows } from './shareRows';

const link = { token: 'abc', expiresAt: null };
const SHARES: ProjectShares = {
  documents: [{ id: 1, title: 'Guide', includeChildren: true, includeIssues: false, ...link }],
  issues: [{ id: 2, sequence: 7, title: 'Fix', extended: false, ...link }],
  views: [{ id: 3, name: 'Board', extended: true, ...link }],
  canRevoke: { issues: true, views: true, documents: true },
};

function openKinds(documentsEnabled: boolean, sharingEnabled: boolean) {
  const project = { ref: 'team.KEY', key: 'KEY', documentsEnabled };
  return shareRows(SHARES, 'ws', { project, sharingEnabled } as ProjectScaffold)
    .filter((row) => row.opens)
    .map((row) => row.kind);
}

test('a document link does not open while Docs is off, and no link while sharing is off', () => {
  assert.deepEqual(openKinds(true, true), ['documents', 'issues', 'views']);
  assert.deepEqual(openKinds(false, true), ['issues', 'views']);
  assert.deepEqual(openKinds(true, false), []);
});
