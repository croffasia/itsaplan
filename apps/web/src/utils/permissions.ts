import type {
  PermissionAction,
  PermissionCatalog,
  PermissionCatalogResource,
  PermissionResource,
  Permissions,
} from '@/lib/api/endpoints/roles';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';

// Whether the viewer of a loaded project may take an action in it. An owner holds every
// action.
export function viewerCan(
  project: Pick<ProjectScaffold, 'viewer' | 'permissions'>,
  resource: PermissionResource,
  action: PermissionAction,
): boolean {
  return project.viewer.role === 'owner' || project.permissions[resource]?.[action] === true;
}

// Reads the catalog's per-resource action subsets: a cell outside its resource's
// subset carries no permission and is not rendered.
export function catalogSupport(catalog: PermissionCatalog) {
  const byResource = new Map(catalog.resources.map((r) => [r.key, new Set(r.actions)]));
  return (resource: PermissionResource, action: PermissionAction) =>
    byResource.get(resource)?.has(action) === true;
}

// The actions switched together with one: granting it grants every action before it,
// denying it denies every action after it. `actions` are in catalog order.
export function linkedActions(
  actions: PermissionAction[],
  action: PermissionAction,
  granted: boolean,
): PermissionAction[] {
  const at = actions.indexOf(action);
  return granted ? actions.slice(0, at + 1) : actions.slice(at);
}

// The resources where a matrix grants an action without one before it, which the API
// refuses to save.
export function permissionGaps(
  catalog: PermissionCatalog,
  permissions: Permissions,
): PermissionResource[] {
  return catalog.resources
    .filter(({ key, actions }) => {
      const row = catalog.actions
        .filter((action) => actions.includes(action))
        .map((action) => permissions[key]?.[action] === true);
      return row.some((granted, i) => granted && row[i - 1] === false);
    })
    .map((resource) => resource.key);
}

// A full matrix over the catalog, reading each flag from `source` and defaulting
// anything missing, non-boolean or unsupported by the resource to false. Mirrors
// normalizePermissions on the API, so what the UI shows is what a save keeps.
export function matrixFromCatalog(catalog: PermissionCatalog, source: unknown): Permissions {
  const src = (source && typeof source === 'object' ? source : {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const out = {} as Permissions;
  for (const resource of catalog.resources) {
    const entry = src[resource.key] ?? heldBefore(resource, src);
    const row = {} as Record<PermissionAction, boolean>;
    for (const action of catalog.actions) {
      row[action] = resource.actions.includes(action) && entry?.[action] === true;
    }
    out[resource.key] = row;
  }
  return out;
}

// What a role that holds nothing of a resource a build added yet holds of it.
function heldBefore(
  resource: PermissionCatalogResource,
  src: Record<string, Record<string, unknown> | undefined>,
): Record<string, unknown> | undefined {
  if (resource.from) return src[resource.from];
  return resource.grants && Object.fromEntries(resource.grants.map((action) => [action, true]));
}

// Every action the catalog's resources support: the matrix an owner resolves to,
// who bypasses the stored one entirely.
function fullMatrix(catalog: PermissionCatalog): Permissions {
  const out = {} as Permissions;
  for (const resource of catalog.resources) {
    const row = {} as Record<PermissionAction, boolean>;
    for (const action of catalog.actions) row[action] = resource.actions.includes(action);
    out[resource.key] = row;
  }
  return out;
}

// What a project membership resolves to, read from the team's roles rather than
// carried on every member: an owner gets everything, anyone else the matrix of the
// role they hold, or of the default role when they carry none. Undefined
// while the catalog or the roles are still loading, which renders as a skeleton.
export function membershipPermissions(
  catalog: PermissionCatalog | undefined,
  roles: { id: number; isDefault: boolean; permissions: Permissions }[],
  member: { role: 'owner' | 'member'; roleId: number | null },
): Permissions | undefined {
  if (!catalog) return undefined;
  if (member.role === 'owner') return fullMatrix(catalog);
  if (roles.length === 0) return undefined;
  const role = roles.find((r) => r.id === member.roleId) ?? roles.find((r) => r.isDefault);
  return matrixFromCatalog(catalog, role?.permissions ?? {});
}

export interface PermissionGroup {
  // The key of the group's title in messages (permissions.groups).
  key: string;
  resources: PermissionResource[];
}

// The resources shown together in the role editor. Ordering is display order.
const GROUP_DEFS: PermissionGroup[] = [
  {
    key: 'workItems',
    resources: [
      'work_items',
      'initiatives',
      'global_initiatives',
      'cycles',
      'team_cycles',
      'views',
    ],
  },
  { key: 'dashboards', resources: ['dashboards'] },
  { key: 'documents', resources: ['documents'] },
  { key: 'notes', resources: ['note_boards'] },
  {
    key: 'ai',
    resources: [
      'ai_agents',
      'agent_schedules',
      'integrations',
      'agent_skills',
      'agent_tools',
      'agent_usage',
    ],
  },
  {
    key: 'configuration',
    resources: [
      'states',
      'issue_types',
      'labels',
      'custom_fields',
      'issue_templates',
      'workflow_config',
      'actions',
      'webhooks',
      'repositories',
    ],
  },
  { key: 'members', resources: ['members_manage', 'members_invite'] },
  { key: 'project', resources: ['danger_zone'] },
];

// Order the catalog's resources into display groups. A resource a build adds sits right
// after or right before the one it names. Any other resource not covered by GROUP_DEFS
// falls into a trailing "Other" group, so nothing silently disappears from the editor.
export function groupResources(
  resources: PermissionResource[],
  catalog: PermissionCatalogResource[] = [],
): PermissionGroup[] {
  const present = new Set(resources);
  const besides = (side: 'after' | 'before', resource: PermissionResource) =>
    catalog.filter((one) => one[side] === resource).map((one) => one.key);
  const groups = GROUP_DEFS.map((g) => ({
    key: g.key,
    resources: g.resources
      .flatMap((r) => [...besides('before', r), r, ...besides('after', r)])
      .filter((r) => present.has(r)),
  })).filter((g) => g.resources.length > 0);
  const placed = new Set(groups.flatMap((g) => g.resources));
  const other = resources.filter((r) => !placed.has(r));
  if (other.length) groups.push({ key: 'other', resources: other });
  return groups;
}
