import type {
  PermissionAction,
  PermissionResource,
  Permissions,
  Role,
} from '@/lib/api/endpoints/roles';
import type { MemberOption } from './memberOption';

export const OWNER_VALUE = 'owner';

// An agent works under a role, which caps what its key and its tools may do, so it is
// never offered ownership: the API refuses it, and the row controls already hide it.
export function ownerOffered(canGrantOwner: boolean, targets: MemberOption[]): boolean {
  return (
    canGrantOwner && !targets.some((target) => target.kind === 'member' && target.candidate.isAgent)
  );
}

// The role the dialog submits: the one picked, unless that is an owner not on offer, and
// otherwise the role the dialog starts on.
export function chosenRole(
  roleValue: string,
  defaultRoleId: number | undefined,
  owner: boolean,
): string {
  if (roleValue && (roleValue !== OWNER_VALUE || owner)) return roleValue;
  return defaultRoleId != null ? String(defaultRoleId) : '';
}

// The API refuses a role that holds a permission the granter lacks. A null limit is an
// owner of the project or someone who runs its team, who may grant any role.
export function grantableRole(role: Pick<Role, 'permissions'>, limit: Permissions | null): boolean {
  if (!limit) return true;
  return Object.entries(role.permissions).every(([resource, actions]) =>
    Object.entries(actions).every(
      ([action, on]) =>
        !on || limit[resource as PermissionResource]?.[action as PermissionAction] === true,
    ),
  );
}
