import type { Team } from '@/lib/api/endpoints/teams';

// Leaving is offered only where the API allows it: the last owner has nobody to hand
// the team over to, and a membership a provisioned group granted ends at the identity
// provider. The API checks the caller's own row, not the rank a workspace grant raises.
export function canLeaveTeam(team: Pick<Team, 'memberRole' | 'ownerCount' | 'source'>): boolean {
  if (team.memberRole === null) return false;
  if (team.memberRole === 'owner' && team.ownerCount === 1) return false;
  return !(team.source === 'scim' && team.memberRole === 'member');
}
