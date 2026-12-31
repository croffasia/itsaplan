// Permission model for team roles. A role carries a matrix: for each resource the
// read/create/edit/delete flags. The matrix is stored as jsonb on team_role and
// enforced by the API (apps/api/src/shared/access.ts). Owners bypass the matrix
// entirely (full access).

const CORE_RESOURCES = [
  'work_items',
  'comments',
  'internal_comments',
  'attachments',
  'initiatives',
  'global_initiatives',
  'cycles',
  'team_cycles',
  'dashboards',
  'documents',
  'views',
  'members_invite',
  'members_manage',
  'states',
  'issue_types',
  'labels',
  'ai_agents',
  'agent_schedules',
  'integrations',
  'agent_skills',
  'agent_tools',
  'agent_usage',
  'custom_fields',
  'issue_templates',
  'workflow_config',
  'actions',
  'webhooks',
  'repositories',
  'note_boards',
  'import_export',
  'danger_zone',
] as const;
export type PermissionResource = (typeof CORE_RESOURCES)[number];

// The resources in the order a matrix lists them, with those setPermissionExtensions added.
export const PERMISSION_RESOURCES: PermissionResource[] = [...CORE_RESOURCES];

// In granting order: a role is saved with an action only together with every supported
// one before it.
export const PERMISSION_ACTIONS = ['read', 'create', 'edit', 'delete'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export type ResourcePermissions = Record<PermissionAction, boolean>;
export type Permissions = Record<PermissionResource, ResourcePermissions>;

// Resources that do not carry the whole CRUD set: the danger zone is the project's
// settings page and its deletion, the workflow config is read and written, an invite
// is created and revoked but never edited, the repository settings are shown only to
// whoever may change them, and what the agents spent is only read. Everyone in a
// workspace reads its global initiatives, whoever reads cycles in a project of a team reads
// its team cycles, and whoever reads work items reads their comments and attachments, so a role
// only grants changing them. The author of a comment edits and deletes it. A resource left out here
// supports every action. Unsupported cells stay present and false, so a caller reads any
// cell without a lookup.
const RESOURCE_ACTIONS: Partial<Record<PermissionResource, readonly PermissionAction[]>> = {
  danger_zone: ['read', 'delete'],
  comments: ['create'],
  internal_comments: ['read', 'create'],
  attachments: ['create', 'edit', 'delete'],
  global_initiatives: ['create', 'edit', 'delete'],
  team_cycles: ['create', 'edit', 'delete'],
  workflow_config: ['read', 'edit'],
  repositories: ['edit'],
  agent_usage: ['read'],
  members_invite: ['read', 'create', 'delete'],
};

// What a role that holds nothing of these yet holds of them: each action together with the
// work_items action named here.
const FROM_WORK_ITEMS: Partial<
  Record<PermissionResource, Partial<Record<PermissionAction, PermissionAction>>>
> = {
  comments: { create: 'edit' },
  internal_comments: { read: 'edit', create: 'edit' },
  attachments: { create: 'edit', edit: 'edit', delete: 'delete' },
};

export function fromWorkItems(resource: PermissionResource) {
  return FROM_WORK_ITEMS[resource];
}

// A resource a build adds to the matrix. It is listed right after `after`, or right before
// `before`, in the matrix and in that resource's group of the role editor; resources placed
// at the same one keep the order of the list. It supports `actions`, every action when unset.
// A role that holds nothing of it yet, as one saved before it existed, holds what it holds of
// `from`, or the actions in `grants`, or nothing.
export type PermissionExtension = {
  resource: string;
  actions?: readonly PermissionAction[];
  // See needsWorkItems.
  needsWorkItems?: boolean;
} & (
  { after: PermissionResource; before?: never } | { before: PermissionResource; after?: never }
) &
  (
    | { from?: PermissionResource; grants?: never }
    | { grants: readonly PermissionAction[]; from?: never }
  );

const extensions = new Map<string, PermissionExtension>();

// For a build that extends the matrix: called at startup, before any request. Called with
// no argument it puts the core's matrix back, which is how a test undoes one.
export function setPermissionExtensions(list: PermissionExtension[] = []): void {
  for (const extension of list) assertExtension(extension);
  extensions.clear();
  const placed = (side: 'after' | 'before', resource: PermissionResource) =>
    list.filter((one) => one[side] === resource).map((one) => one.resource as PermissionResource);
  PERMISSION_RESOURCES.splice(
    0,
    PERMISSION_RESOURCES.length,
    ...CORE_RESOURCES.flatMap((resource) => [
      ...placed('before', resource),
      resource,
      ...placed('after', resource),
    ]),
  );
  for (const extension of list) extensions.set(extension.resource, extension);
}

function assertExtension(extension: PermissionExtension): void {
  const at = extension.after ?? extension.before;
  if (!(CORE_RESOURCES as readonly string[]).includes(at)) {
    throw new Error(`${extension.resource} is placed by ${at}, which the core matrix lacks`);
  }
  // A role holds an action only with every supported one before it.
  const supported = extension.actions ?? PERMISSION_ACTIONS;
  const grants = extension.grants ?? [];
  if (!supported.slice(0, grants.length).every((action) => grants.includes(action))) {
    throw new Error(`${extension.resource} grants ${grants.join(', ')} out of granting order`);
  }
}

export function permissionExtension(resource: PermissionResource): PermissionExtension | undefined {
  return extensions.get(resource);
}

export function resourceActions(resource: PermissionResource): readonly PermissionAction[] {
  return extensions.get(resource)?.actions ?? RESOURCE_ACTIONS[resource] ?? PERMISSION_ACTIONS;
}

// What a role that holds nothing of the resource yet holds of it.
function heldBefore(resource: PermissionResource, src: Record<string, unknown>): unknown {
  const sources = FROM_WORK_ITEMS[resource];
  if (sources) {
    const held = normalizeResource('work_items', src.work_items);
    return Object.fromEntries(
      Object.entries(sources).map(([action, source]) => [action, held[source]]),
    );
  }
  const extension = extensions.get(resource);
  if (extension?.from) return src[extension.from];
  return extension?.grants && Object.fromEntries(extension.grants.map((action) => [action, true]));
}

function allowAll(resource: PermissionResource): ResourcePermissions {
  const allowed = resourceActions(resource);
  return Object.fromEntries(
    PERMISSION_ACTIONS.map((a) => [a, allowed.includes(a)]),
  ) as ResourcePermissions;
}

function denyAll(): ResourcePermissions {
  return { read: false, create: false, edit: false, delete: false };
}

// All flags false — the base a normalizer starts from.
export function emptyPermissions(): Permissions {
  return Object.fromEntries(PERMISSION_RESOURCES.map((r) => [r, denyAll()])) as Permissions;
}

// Every supported action allowed — the effective matrix for an owner (owners bypass
// checks, but this is returned so a member context always carries a resolved matrix).
export function fullPermissions(): Permissions {
  return Object.fromEntries(PERMISSION_RESOURCES.map((r) => [r, allowAll(r)])) as Permissions;
}

// The matrix of the default system role ("Member") as migrations 0160, 0162 and 0174 leave
// it. A member with no role resolves to it.
export function defaultMemberPermissions(): Permissions {
  const all = { create: true, edit: true, read: true, delete: true };
  const read = { read: true };
  const member: Partial<Record<PermissionResource, Partial<ResourcePermissions>>> = {
    work_items: all,
    initiatives: all,
    cycles: all,
    documents: all,
    note_boards: all,
    dashboards: read,
    views: read,
    ai_agents: read,
    agent_schedules: read,
    members_manage: read,
    members_invite: read,
  };
  return normalizePermissions(member);
}

function normalizeResource(resource: PermissionResource, entry: unknown): ResourcePermissions {
  const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
  const allowed = resourceActions(resource);
  return Object.fromEntries(
    PERMISSION_ACTIONS.map((a) => [a, allowed.includes(a) && e[a] === true]),
  ) as ResourcePermissions;
}

// Coerces arbitrary input (a jsonb blob or a request body) into the canonical
// matrix: every resource and action present, values coerced to booleans, unknown
// keys dropped, missing entries and actions the resource does not support
// defaulted to false.
export function normalizePermissions(input: unknown): Permissions {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return Object.fromEntries(
    PERMISSION_RESOURCES.map((resource) => [
      resource,
      normalizeResource(resource, src[resource] ?? heldBefore(resource, src)),
    ]),
  ) as Permissions;
}

const WORK_ITEM_RESOURCES: readonly PermissionResource[] = [
  'comments',
  'internal_comments',
  'attachments',
  'views',
  'cycles',
  'team_cycles',
  'dashboards',
  'states',
  'issue_types',
  'custom_fields',
  'issue_templates',
  'workflow_config',
  'actions',
  'webhooks',
  'import_export',
];

// Whether a resource only shows, sets up or carries work items. It is closed to a person who
// reads none, and a role is saved with it only together with reading them.
export function needsWorkItems(resource: PermissionResource): boolean {
  return extensions.get(resource)?.needsWorkItems ?? WORK_ITEM_RESOURCES.includes(resource);
}

// What a person may do with the permissions they hold. Applied to all of them together: one
// role may read the work items that another sets up.
export function effectivePermissions(held: Permissions): Permissions {
  if (held.work_items.read) return held;
  return {
    ...(Object.fromEntries(
      PERMISSION_RESOURCES.map((r) => [r, needsWorkItems(r) ? denyAll() : held[r]]),
    ) as Permissions),
    work_items: { ...denyAll(), create: held.work_items.create },
  };
}

// The resources where a matrix grants an action without one before it, or that need work items
// it does not read. A role stored before these rules can hold some; the API refuses to save them.
export function permissionGaps(permissions: Permissions): PermissionResource[] {
  return PERMISSION_RESOURCES.filter((resource) => {
    const row = PERMISSION_ACTIONS.filter((a) => resourceActions(resource).includes(a)).map(
      (a) => permissions[resource][a],
    );
    const closed = needsWorkItems(resource) && !permissions.work_items.read;
    if (closed && row.includes(true)) return true;
    return row.some((granted, i) => granted && row[i - 1] === false);
  });
}

export function hasPermission(
  permissions: Permissions,
  resource: PermissionResource,
  action: PermissionAction,
): boolean {
  return permissions[resource]?.[action] === true;
}
