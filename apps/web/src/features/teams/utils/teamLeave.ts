import type { Team } from '@/lib/api/endpoints/teams';

// Leaving is hidden where the API refuses it for the caller's own row, not the rank a
// workspace grant raises: the last owner has nobody to hand the team over to, and a
// membership a provisioned group granted ends at the identity provider.
export function canLeaveTeam(team: Pick<Team, 'memberRole' | 'ownerCount' | 'source'>): boolean {
  if (team.memberRole === null) return false;
  if (team.memberRole === 'owner' && team.ownerCount === 1) return false;
  return !(team.source === 'scim' && team.memberRole === 'member');
}
