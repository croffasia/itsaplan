import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { Team, TeamRole } from '@/lib/api/endpoints/teams';
import type { WorkspaceMember } from '@/lib/api/endpoints/workspaces';
import { TooltipProvider } from '@/components/ui/tooltip';
import teams from '../../../../../messages/en/teams.json';
import members from '../../../../../messages/en/members.json';
import common from '../../../../../messages/en/common.json';
import WorkspaceMemberRow from './WorkspaceMemberRow';

type Membership = WorkspaceMember['teams'][number];

function render(viewer: TeamRole, membership: Partial<Membership> = {}, self = false) {
  const member: WorkspaceMember = {
    userId: 'alex',
    name: 'Alex',
    email: 'alex@example.org',
    image: null,
    teams: [
      {
        teamId: 1,
        role: 'member',
        joinedAt: '2026-01-01',
        source: 'invite',
        scimProtected: false,
        ...membership,
      },
    ],
  };
  const choices = ['Design', 'Research'].map(
    (name, index) =>
      ({ id: index + 1, workspaceId: 42, name, role: viewer, ownerCount: 1 }) as Team,
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ teams, common, members }} timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <WorkspaceMemberRow
            workspaceId={42}
            member={member}
            teams={choices}
            self={self}
            open
            onToggle={() => {}}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('workspace member access', () => {
  it('shows only actual memberships and keeps a read-only team free of actions', () => {
    const row = render('member');
    assert.match(row, /Design/);
    assert.doesNotMatch(
      row,
      /Research|Add to team|Move to another team|Remove from team|Project access/,
    );
  });

  it('allows team managers to assign projects and add members without removing anyone', () => {
    const row = render('manager');
    assert.match(row, /Project access/);
    assert.match(row, /Add to team/);
    assert.doesNotMatch(row, /Move to another team|Remove from team/);
  });

  it('offers owners a move separately from removing the member', () => {
    const row = render('owner');
    assert.match(row, /Move to another team/);
    assert.match(row, /Remove from team/);
  });

  it('keeps manual and promoted members with SCIM project access in their team', () => {
    for (const row of [
      render('owner', { source: 'invite', scimProtected: true }),
      render('owner', { source: 'scim', role: 'manager', scimProtected: true }),
    ]) {
      assert.doesNotMatch(row, /Move to another team|Remove from team/);
      assert.match(row, /Project access/);
      assert.match(row, /Add to team/);
    }
    const promoted = render('owner', { source: 'scim', role: 'manager' });
    assert.match(promoted, /Move to another team/);
    assert.match(promoted, /Remove from team/);
  });

  it('protects the only owner, provisioned memberships and the viewer', () => {
    for (const row of [
      render('owner', { role: 'owner' }),
      render('owner', { source: 'scim' }),
      render('owner', {}, true),
    ]) {
      assert.doesNotMatch(row, /Move to another team|Remove from team/);
    }
  });
});
