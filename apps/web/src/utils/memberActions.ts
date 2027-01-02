import type { MemberRow } from '@/lib/api/endpoints/members';

// Whether the viewer may re-role or remove someone else's membership. Demoting or removing
// an owner takes an owner of the project or someone who runs its team (assertProjectAdmin
// on the API): the member permission alone gets a 403 there.
export function mayChangeMember(
  member: Pick<MemberRow, 'role'>,
  viewer: { runsProject: boolean; permitted: boolean },
): boolean {
  return viewer.runsProject || (member.role !== 'owner' && viewer.permitted);
}
