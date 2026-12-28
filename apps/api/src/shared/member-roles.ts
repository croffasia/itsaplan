import { db, projectMember, teamRole, type DbExecutor } from '@repo/db';
import { eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

export type MemberColumns = Record<'projectId' | 'userId' | 'roleId', SQLWrapper>;

export interface RoleHolders {
  members: number;
  agents: number;
}

// The roles a project membership gives its holder. The core gives the one on the
// membership; a build that gives more keeps the others itself.
export interface MemberRoles {
  // A query of one jsonb value: the matrix of the role, or an array of the matrices of
  // several, which are merged. Null is the default role.
  permissions(member: MemberColumns): SQLWrapper;
  // Who holds the role beside the one on their membership.
  holders(roleId: number): Promise<RoleHolders>;
  // Puts them on another role before the role is deleted. Runs before the memberships move.
  move(tx: DbExecutor, roleId: number, targetRoleId: number | null): Promise<void>;
}

const ONE_ROLE: MemberRoles = {
  permissions: (member) =>
    db
      .select({ permissions: teamRole.permissions })
      .from(teamRole)
      .where(eq(teamRole.id, member.roleId)),
  holders: async () => ({ members: 0, agents: 0 }),
  move: async () => {},
};

let roles = ONE_ROLE;

export function setMemberRoles(next: MemberRoles = ONE_ROLE): void {
  roles = next;
}

export function memberRoles(): MemberRoles {
  return roles;
}

// What a query selects to read a member's access; toMemberContext resolves the value.
export function memberPermissions(member: MemberColumns = projectMember): SQL {
  return sql`${roles.permissions(member)}`.mapWith(teamRole.permissions);
}
