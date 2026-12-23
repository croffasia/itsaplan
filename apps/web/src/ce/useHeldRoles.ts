'use client';

import type { MemberRow } from '@/lib/api/endpoints/members';
import type { HeldRole } from '@/utils/permissions';

// The roles a member of the project holds: the one on the membership. A build whose api
// gives a member several returns them all, that one first.
export default function useHeldRoles(
  _projectKey: string,
): (member: Pick<MemberRow, 'userId' | 'roleId' | 'roleName'>) => HeldRole[] {
  return (member) => [{ id: member.roleId, name: member.roleName }];
}
