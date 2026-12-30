import type {
  PermissionAction,
  PermissionCatalog,
  PermissionCatalogResource,
  PermissionResource,
  Permissions,
  ResourcePermissions,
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

// How far a role goes on a resource. An action is granted only with every one before it, so
// the last one granted names the level.
export type AccessLevel = PermissionAction | 'none';

// The actions a resource supports, in granting order.
export function supportedActions(
  catalog: PermissionCatalog,
  resource: PermissionResource,
): PermissionAction[] {
  const own = catalog.resources.find((r) => r.key === resource)?.actions ?? [];
  return catalog.actions.filter((action) => own.includes(action));
}

export function levelOptions(
  catalog: PermissionCatalog,
  resources: PermissionResource[],
): AccessLevel[] {
  const supported = new Set(resources.flatMap((r) => supportedActions(catalog, r)));
  return ['none', ...catalog.actions.filter((action) => supported.has(action))];
}

const grants = (permissions: Permissions, resource: PermissionResource) =>
  Object.values(permissions[resource] ?? {}).includes(true);

// The resources a matrix grants that need work items it does not read.
export function missingWorkItems(
  catalog: PermissionCatalog,
  permissions: Permissions,
): PermissionResource[] {
  if (permissions.work_items?.read === true) return [];
  return catalog.resources
    .filter((resource) => resource.needsWorkItems && grants(permissions, resource.key))
    .map((resource) => resource.key);
}

// What a role holds of a resource held together with work items once those change. An action
// follows the work items one it comes from, or with `keep` only when that one changes, and is held
// only together with those before it.
function followWorkItems(
  { key, fromWorkItems = {} }: PermissionCatalogResource,
  permissions: Permissions,
  workItems: ResourcePermissions,
  keep: boolean,
): ResourcePermissions {
  const row: ResourcePermissions = { read: false, create: false, edit: false, delete: false };
  let isHeld = true;
  for (const [action, source] of Object.entries(fromWorkItems) as [
    PermissionAction,
    PermissionAction,
  ][]) {
    const isKept = keep && workItems[source] === permissions.work_items[source];
    isHeld &&= isKept ? permissions[key][action] : workItems[source];
    row[action] = isHeld;
  }
  return row;
}

// A resource that lacks the level's action takes the highest it supports below it. What is held
// together with work items follows them. Taking the work items away takes what needs them too, and
// granting something that needs them lets the role read work items.
export function withLevel(
  catalog: PermissionCatalog,
  permissions: Permissions,
  resources: PermissionResource[],
  level: AccessLevel,
): Permissions {
  const granted = level === 'none' ? 0 : catalog.actions.indexOf(level) + 1;
  const next = { ...permissions };
  for (const resource of resources) {
    const supported = supportedActions(catalog, resource);
    next[resource] = Object.fromEntries(
      catalog.actions.map((action, i) => [action, i < granted && supported.includes(action)]),
    ) as ResourcePermissions;
  }
  if (resources.includes('work_items')) {
    for (const resource of catalog.resources.filter((one) => one.fromWorkItems)) {
      const keep = !resources.includes(resource.key);
      next[resource.key] = followWorkItems(resource, permissions, next.work_items, keep);
    }
  }
  const missing = missingWorkItems(catalog, next);
  if (missing.length > 0 && resources.includes('work_items')) {
    return withLevel(catalog, next, missing, 'none');
  }
  if (missing.some((resource) => resources.includes(resource))) {
    return { ...next, work_items: { ...next.work_items, read: true } };
  }
  return next;
}

// What withLevel lets the role read and what it closes besides the resources it is given.
export function linkedChanges(
  catalog: PermissionCatalog,
  permissions: Permissions,
  resources: PermissionResource[],
  level: AccessLevel,
): { opens: PermissionResource[]; closes: PermissionResource[] } {
  const next = withLevel(catalog, permissions, resources, level);
  const others = catalog.resources
    .map((resource) => resource.key)
    .filter((key) => !resources.includes(key));
  return {
    opens: others.filter((key) => !permissions[key].read && next[key].read),
    closes: others.filter((key) => grants(permissions, key) && !grants(next, key)),
  };
}

// The level the resources are all on. Null when they differ, or when one grants an action
// without one before it.
export function accessLevel(
  catalog: PermissionCatalog,
  permissions: Permissions,
  resources: PermissionResource[],
): AccessLevel | null {
  const matches = (level: AccessLevel) => {
    const at = withLevel(catalog, permissions, resources, level);
    return resources.every((r) =>
      catalog.actions.every((action) => (permissions[r]?.[action] === true) === at[r][action]),
    );
  };
  return levelOptions(catalog, resources).find(matches) ?? null;
}

// The resources where a matrix grants an action without one before it.
export function outOfOrder(
  catalog: PermissionCatalog,
  permissions: Permissions,
): PermissionResource[] {
  return catalog.resources
    .map((resource) => resource.key)
    .filter((key) => accessLevel(catalog, permissions, [key]) === null);
}

// The resources the API refuses to save a role with.
export function permissionGaps(
  catalog: PermissionCatalog,
  permissions: Permissions,
): PermissionResource[] {
  return [...outOfOrder(catalog, permissions), ...missingWorkItems(catalog, permissions)];
}

// A role only grants changing these: whoever reads the resource named here reads them too.
const READ_WITH: Partial<Record<PermissionResource, PermissionResource>> = {
  comments: 'work_items',
  attachments: 'work_items',
  global_initiatives: 'initiatives',
  team_cycles: 'cycles',
};

export function readsWithoutGrant(permissions: Permissions, resource: PermissionResource): boolean {
  const source = READ_WITH[resource];
  return source !== undefined && permissions[source]?.read === true;
}

// The groups a matrix lets change something in, and those it only lets read.
export function accessSummary(
  catalog: PermissionCatalog,
  permissions: Permissions,
): { change: string[]; view: string[] } {
  const change: string[] = [];
  const view: string[] = [];
  for (const { key, resources } of catalogGroups(catalog)) {
    const held = resources.flatMap((r) => catalog.actions.filter((a) => permissions[r]?.[a]));
    if (held.some((action) => action !== 'read')) change.push(key);
    else if (held.length > 0) view.push(key);
  }
  return { change, view };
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

// What a role saved before the resource existed holds of it.
function heldBefore(
  resource: PermissionCatalogResource,
  src: Record<string, Record<string, unknown> | undefined>,
): Record<string, unknown> | undefined {
  if (resource.fromWorkItems)
    return Object.fromEntries(
      Object.entries(resource.fromWorkItems).map(([action, held]) => [
        action,
        src.work_items?.[held],
      ]),
    );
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

// A role a member holds. A null id is the default role.
export interface HeldRole {
  id: number | null;
  name: string | null;
}

// What the matrices give together. When none of them reads work items, what needs those is
// closed, and so is changing them; the API still lets the person create one.
export function mergeMatrices(catalog: PermissionCatalog, matrices: Permissions[]): Permissions {
  const out = {} as Permissions;
  for (const { key } of catalog.resources) {
    out[key] = Object.fromEntries(
      catalog.actions.map((action) => [action, matrices.some((matrix) => matrix[key][action])]),
    ) as ResourcePermissions;
  }
  if (out.work_items.read) return out;
  return {
    ...withLevel(catalog, out, missingWorkItems(catalog, out), 'none'),
    work_items: { ...out.work_items, edit: false, delete: false },
  };
}

// What a project membership resolves to, read from the team's roles rather than
// carried on every member: an owner gets everything, anyone else the matrices of the
// roles they hold, the default one for a null id. Undefined while the catalog or the
// roles are still loading, which renders as a skeleton.
export function membershipPermissions(
  catalog: PermissionCatalog | undefined,
  roles: { id: number; isDefault: boolean; permissions: Permissions }[],
  standing: 'owner' | 'member',
  held: HeldRole[],
): Permissions | undefined {
  if (!catalog) return undefined;
  if (standing === 'owner') return fullMatrix(catalog);
  if (roles.length === 0) return undefined;
  const matrices = held.map(({ id }) => {
    const role = roles.find((r) => r.id === id) ?? roles.find((r) => r.isDefault);
    return matrixFromCatalog(catalog, role?.permissions);
  });
  return mergeMatrices(catalog, matrices);
}

export function heldRoleNames(held: HeldRole[]): string | null {
  return held.flatMap(({ name }) => name ?? []).join(', ') || null;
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
      'comments',
      'internal_comments',
      'attachments',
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
  { key: 'importExport', resources: ['import_export'] },
  { key: 'dangerZone', resources: ['danger_zone'] },
];

// The catalog's resources in display groups. A resource a build adds sits right after or
// right before the one it names. Any other resource not covered by GROUP_DEFS falls into a
// trailing "Other" group, so nothing silently disappears from the editor.
export function catalogGroups({ resources }: PermissionCatalog): PermissionGroup[] {
  const present = new Set(resources.map((r) => r.key));
  const besides = (side: 'after' | 'before', resource: PermissionResource) =>
    resources.filter((one) => one[side] === resource).map((one) => one.key);
  const groups = GROUP_DEFS.map((g) => ({
    key: g.key,
    resources: g.resources
      .flatMap((r) => [...besides('before', r), r, ...besides('after', r)])
      .filter((r) => present.has(r)),
  })).filter((g) => g.resources.length > 0);
  const placed = new Set(groups.flatMap((g) => g.resources));
  const other = [...present].filter((r) => !placed.has(r));
  if (other.length) groups.push({ key: 'other', resources: other });
  return groups;
}
