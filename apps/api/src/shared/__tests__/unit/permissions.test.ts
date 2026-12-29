import { afterEach, describe, it, expect } from 'bun:test';
import {
  PERMISSION_RESOURCES,
  emptyPermissions,
  fullPermissions,
  defaultMemberPermissions,
  effectivePermissions,
  needsWorkItems,
  permissionExtension,
  hasPermission,
  normalizePermissions,
  permissionGaps,
  resourceActions,
  setPermissionExtensions,
  type PermissionResource,
} from '../../permissions';
import { mergePermissions, readOnlyPermissions, workspaceRoleGrant } from '../../workspace-roles';

// Unit test: the permission matrix is a set of pure functions with no session,
// no HTTP, and no database, so they are tested directly (no Eden Treaty). This
// is the template for the unit/ folder.
describe('hasPermission', () => {
  it('is false for every cell of an empty matrix', () => {
    const p = emptyPermissions();
    expect(hasPermission(p, 'work_items', 'read')).toBe(false);
    expect(hasPermission(p, 'members_manage', 'delete')).toBe(false);
  });

  it('is true for every cell of a full matrix', () => {
    const p = fullPermissions();
    expect(hasPermission(p, 'work_items', 'delete')).toBe(true);
    expect(hasPermission(p, 'members_manage', 'create')).toBe(true);
  });

  it('grants the default member full work_items, and the member list to read only', () => {
    const p = defaultMemberPermissions();
    expect(hasPermission(p, 'work_items', 'create')).toBe(true);
    expect(hasPermission(p, 'work_items', 'delete')).toBe(true);
    expect(hasPermission(p, 'note_boards', 'create')).toBe(true);
    expect(hasPermission(p, 'note_boards', 'delete')).toBe(true);
    expect(hasPermission(p, 'documents', 'create')).toBe(true);
    expect(hasPermission(p, 'documents', 'delete')).toBe(true);
    expect(hasPermission(p, 'dashboards', 'read')).toBe(true);
    expect(hasPermission(p, 'dashboards', 'edit')).toBe(false);
    expect(hasPermission(p, 'members_manage', 'read')).toBe(true);
    expect(hasPermission(p, 'members_manage', 'edit')).toBe(false);
    expect(hasPermission(p, 'members_manage', 'delete')).toBe(false);
  });
});

describe('comment permissions', () => {
  it('keeps public comments for existing editors and respects an explicit denial', () => {
    const work_items = { read: true, create: true, edit: true };
    const editor = normalizePermissions({ work_items });
    expect(editor.issue_comments.create).toBe(true);
    expect(editor.internal_comments.read).toBe(false);
    expect(normalizePermissions({ work_items, issue_comments: {} }).issue_comments.create).toBe(
      false,
    );
    expect(
      normalizePermissions({ work_items: { read: true, create: true } }).issue_comments.create,
    ).toBe(false);
    expect(defaultMemberPermissions().internal_comments.create).toBe(true);
  });

  it('requires work item access and keeps internal comments independent', () => {
    const comments = { issue_comments: { create: true }, internal_comments: { read: true } };
    const held = normalizePermissions(comments);
    expect(permissionGaps(held)).toEqual(['issue_comments', 'internal_comments']);
    expect(effectivePermissions(held)).toEqual(emptyPermissions());
    const client = normalizePermissions({
      work_items: { read: true },
      issue_comments: { create: true },
    });
    expect(permissionGaps(client)).toEqual([]);
    expect(client.work_items.edit).toBe(false);
    expect(client.internal_comments.read).toBe(false);
    expect(
      permissionGaps(normalizePermissions({ ...client, internal_comments: { create: true } })),
    ).toEqual(['internal_comments']);
  });
});

describe('normalizePermissions', () => {
  it('returns an all-false matrix for non-object input', () => {
    expect(normalizePermissions(null)).toEqual(emptyPermissions());
    expect(normalizePermissions('nope')).toEqual(emptyPermissions());
  });

  it('keeps known cells and drops unknown resources and actions', () => {
    const p = normalizePermissions({
      work_items: { read: true, destroy: true },
      not_a_resource: { read: true },
    });
    expect(hasPermission(p, 'work_items', 'read')).toBe(true);
    expect(hasPermission(p, 'work_items', 'create')).toBe(false);
    expect((p as Record<string, unknown>).not_a_resource).toBeUndefined();
  });

  it('counts only strict true, coercing every other value to false', () => {
    const p = normalizePermissions({
      work_items: { read: true, create: 'true', edit: 1, delete: false },
    });
    expect(hasPermission(p, 'work_items', 'read')).toBe(true);
    expect(hasPermission(p, 'work_items', 'create')).toBe(false);
    expect(hasPermission(p, 'work_items', 'edit')).toBe(false);
    expect(hasPermission(p, 'work_items', 'delete')).toBe(false);
  });
});

describe('permissionGaps', () => {
  it('finds none in the matrices the code builds', () => {
    expect(permissionGaps(emptyPermissions())).toEqual([]);
    expect(permissionGaps(fullPermissions())).toEqual([]);
    expect(permissionGaps(defaultMemberPermissions())).toEqual([]);
    expect(permissionGaps(readOnlyPermissions())).toEqual([]);
  });
});

describe('effectivePermissions', () => {
  it('closes what needs work items to who reads none, and changing them', () => {
    const held = {
      ...fullPermissions(),
      work_items: { ...fullPermissions().work_items, read: false },
    };
    const effective = effectivePermissions(held);
    expect(effective.work_items).toEqual({ read: false, create: true, edit: false, delete: false });
    for (const resource of PERMISSION_RESOURCES.filter((r) => r !== 'work_items')) {
      const expected = needsWorkItems(resource) ? emptyPermissions() : held;
      expect(effective[resource]).toEqual(expected[resource]);
    }
  });

  it('leaves everything to who reads them', () => {
    const held = normalizePermissions({ work_items: { read: true }, webhooks: { read: true } });
    expect(effectivePermissions(held)).toEqual(held);
  });
});

describe('setPermissionExtensions', () => {
  const first = 'agent_first' as PermissionResource;
  const second = 'agent_second' as PermissionResource;
  const third = 'agent_third' as PermissionResource;
  const extend = () =>
    setPermissionExtensions([
      { resource: first, after: 'ai_agents', from: 'ai_agents' },
      { resource: second, after: 'ai_agents', actions: ['read', 'edit'], grants: ['read'] },
      { resource: third, before: 'documents' },
    ]);

  afterEach(() => setPermissionExtensions());

  it('lists each resource right after or before the one it names, in the order given', () => {
    extend();
    const at = PERMISSION_RESOURCES.indexOf('ai_agents');
    expect(PERMISSION_RESOURCES.slice(at, at + 3)).toEqual(['ai_agents', first, second]);
    const docs = PERMISSION_RESOURCES.indexOf('documents');
    expect(PERMISSION_RESOURCES[docs - 1]).toBe(third);
    expect(permissionExtension(first)?.from).toBe('ai_agents');
    expect(permissionExtension('ai_agents')).toBeUndefined();
  });

  it('needs work items when it says so', () => {
    setPermissionExtensions([{ resource: first, after: 'work_items', needsWorkItems: true }]);
    expect(needsWorkItems(first)).toBe(true);
    expect(permissionGaps(normalizePermissions({ [first]: { read: true } }))).toEqual([first]);
    extend();
    expect(needsWorkItems(first)).toBe(false);
  });

  it('supports every action unless it names its own', () => {
    extend();
    expect(resourceActions(first)).toEqual(['read', 'create', 'edit', 'delete']);
    expect(resourceActions(second)).toEqual(['read', 'edit']);
    expect(fullPermissions()[second]).toEqual({
      create: false,
      edit: true,
      read: true,
      delete: false,
    });
  });

  it('gives a role that holds nothing of it what `from` or `grants` say, until it is saved', () => {
    extend();
    const saved = { ai_agents: { read: true, edit: true } };
    expect(normalizePermissions(saved)[first]).toMatchObject({ read: true, edit: true });
    expect(normalizePermissions(saved)[second]).toMatchObject({ read: true, edit: false });
    expect(normalizePermissions({ documents: { read: true } })[third].read).toBe(false);
    const own = { ...saved, [first]: { read: false }, [second]: { read: false } };
    expect(normalizePermissions(own)[first].read).toBe(false);
    expect(normalizePermissions(own)[second].read).toBe(false);
  });

  it('gives the default role what the extension says, and nothing without a source', () => {
    extend();
    expect(defaultMemberPermissions()[first]).toEqual(defaultMemberPermissions().ai_agents);
    expect(defaultMemberPermissions()[second].read).toBe(true);
    expect(defaultMemberPermissions()[third].read).toBe(false);
  });

  it('reaches a workspace admin, whose matrix is built when it is read', () => {
    extend();
    const grant = workspaceRoleGrant('admin');
    if (grant === 'owner' || grant === null) throw new Error('admin grants a matrix');
    expect(grant[first].read).toBe(true);
    expect(grant[third].read).toBe(true);
    expect(mergePermissions(grant, readOnlyPermissions())[first].edit).toBe(false);
  });

  it('refuses a place the core matrix lacks and grants out of granting order', () => {
    const elsewhere = 'agent_other' as PermissionResource;
    expect(() => setPermissionExtensions([{ resource: first, after: elsewhere }])).toThrow();
    expect(() =>
      setPermissionExtensions([{ resource: first, after: 'ai_agents', grants: ['edit'] }]),
    ).toThrow();
    expect(PERMISSION_RESOURCES).not.toContain(first);
  });

  it('puts the core matrix back when called with nothing', () => {
    extend();
    setPermissionExtensions();
    expect(PERMISSION_RESOURCES).not.toContain(first);
    expect(permissionExtension(first)).toBeUndefined();
  });
});
