import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  PermissionCatalog,
  PermissionResource,
  Permissions,
  ResourcePermissions,
} from '@/lib/api/endpoints/roles';
import {
  accessLevel,
  accessSummary,
  catalogGroups,
  heldRoleNames,
  levelOptions,
  linkedChanges,
  matrixFromCatalog,
  membershipPermissions,
  missingWorkItems,
  outOfOrder,
  readsWithoutGrant,
  withLevel,
  type AccessLevel,
} from './permissions';

const added = 'agent_added' as PermissionResource;
const before = 'doc_before' as PermissionResource;
const loose = 'agent_loose' as PermissionResource;

const actions = ['read', 'create', 'edit', 'delete'];

describe('catalogGroups', () => {
  it('puts a resource a build adds right after or before the one it names', () => {
    const catalog = {
      resources: [
        { key: before, actions, before: 'documents' },
        { key: 'documents', actions },
        { key: 'ai_agents', actions },
        { key: added, actions, after: 'ai_agents', from: 'documents' },
        { key: 'integrations', actions },
      ],
      actions,
    } as PermissionCatalog;
    assert.deepEqual(catalogGroups(catalog), [
      { key: 'documents', resources: [before, 'documents'] },
      { key: 'ai', resources: ['ai_agents', added, 'integrations'] },
    ]);
  });

  it('leaves a resource no group knows in Other', () => {
    const catalog = { resources: [{ key: loose, actions }], actions } as PermissionCatalog;
    assert.deepEqual(catalogGroups(catalog), [{ key: 'other', resources: [loose] }]);
  });
});

describe('matrixFromCatalog', () => {
  const catalog = {
    resources: [
      { key: 'ai_agents', actions: ['read', 'edit'] },
      { key: added, actions: ['read', 'edit'], after: 'ai_agents', from: 'ai_agents' },
      { key: before, actions: ['read', 'edit'], before: 'documents', grants: ['read'] },
    ],
    actions: ['read', 'edit'],
  } as PermissionCatalog;

  it('reads a role that holds nothing of a resource as its `from` or `grants` say', () => {
    const matrix = matrixFromCatalog(catalog, { ai_agents: { read: true } });
    assert.equal(matrix[added].read, true);
    assert.equal(matrix[added].edit, false);
    assert.equal(matrix[before].read, true);
    assert.equal(matrix[before].edit, false);
  });

  it('reads comments and files of a role saved before they had rights from work items', () => {
    const split = {
      resources: [
        { key: 'work_items', actions: ['read', 'edit'] },
        { key: 'attachments', actions: ['create'], fromWorkItems: { create: 'edit' } },
      ],
      actions: ['read', 'create', 'edit'],
    } as PermissionCatalog;
    const create = (source: unknown) => matrixFromCatalog(split, source).attachments.create;
    assert.equal(create({ work_items: { read: true, edit: true } }), true);
    assert.equal(create({ work_items: { read: true } }), false);
    assert.equal(create({ work_items: { edit: true }, attachments: {} }), false);
  });

  it('keeps what the role saved of the resource', () => {
    const matrix = matrixFromCatalog(catalog, {
      ai_agents: { read: true },
      [added]: { read: false },
      [before]: { read: false },
    });
    assert.equal(matrix[added].read, false);
    assert.equal(matrix[before].read, false);
  });
});

describe('membershipPermissions', () => {
  const catalog = {
    resources: [
      { key: 'work_items', actions: ['read', 'edit'] },
      { key: 'ai_agents', actions: ['read', 'edit'] },
      { key: 'documents', actions: ['read', 'edit'] },
    ],
    actions: ['read', 'edit'],
  } as PermissionCatalog;
  const roles = [
    { id: 1, isDefault: true, permissions: { ai_agents: { read: true } } },
    { id: 2, isDefault: false, permissions: { documents: { read: true, edit: true } } },
  ] as unknown as Parameters<typeof membershipPermissions>[1];
  const held = [
    { id: null, name: null },
    { id: 2, name: 'Writer' },
  ];

  it('merges the roles a member holds, the default one for a null id', () => {
    const one = membershipPermissions(catalog, roles, 'member', held.slice(0, 1))!;
    assert.deepEqual([one.ai_agents.read, one.documents.read], [true, false]);
    const both = membershipPermissions(catalog, roles, 'member', held)!;
    assert.deepEqual(both.ai_agents, { read: true, edit: false });
    assert.deepEqual(both.documents, { read: true, edit: true });
    assert.equal(heldRoleNames(held), 'Writer');
    assert.equal(heldRoleNames(held.slice(0, 1)), null);
  });

  it('closes changing work items and what needs them unless one of the roles reads them', () => {
    const withItems = {
      ...catalog,
      resources: [
        { key: 'work_items', actions: ['read', 'edit'] },
        { key: 'cycles', actions: ['read'], needsWorkItems: true },
      ],
    } as PermissionCatalog;
    const both = [
      {
        id: 1,
        isDefault: true,
        permissions: { cycles: { read: true }, work_items: { edit: true } },
      },
      { id: 2, isDefault: false, permissions: { work_items: { read: true } } },
    ] as unknown as typeof roles;
    const alone = membershipPermissions(withItems, both, 'member', held.slice(0, 1))!;
    assert.deepEqual([alone.cycles.read, alone.work_items.edit], [false, false]);
    const together = membershipPermissions(withItems, both, 'member', held)!;
    assert.deepEqual([together.cycles.read, together.work_items.edit], [true, true]);
  });

  it('gives an owner everything', () => {
    const all = membershipPermissions(catalog, roles, 'owner', held.slice(0, 1))!;
    assert.equal(all.documents.edit, true);
  });
});

describe('access levels', () => {
  const catalog = {
    resources: [
      { key: 'work_items', actions },
      {
        key: 'internal_comments',
        actions: ['read', 'create'],
        needsWorkItems: true,
        fromWorkItems: { read: 'edit', create: 'edit' },
      },
      {
        key: 'attachments',
        actions: ['create', 'edit', 'delete'],
        needsWorkItems: true,
        fromWorkItems: { create: 'edit', edit: 'edit', delete: 'delete' },
      },
      { key: 'initiatives', actions },
      { key: 'global_initiatives', actions: ['create', 'edit', 'delete'] },
      { key: 'views', actions, needsWorkItems: true },
      { key: 'cycles', actions, needsWorkItems: true },
      { key: 'team_cycles', actions: ['create', 'edit', 'delete'], needsWorkItems: true },
      { key: 'dashboards', actions, needsWorkItems: true },
      { key: 'workflow_config', actions: ['read', 'edit'], needsWorkItems: true },
      { key: 'agent_usage', actions: ['read'] },
      { key: 'danger_zone', actions: ['read', 'delete'] },
    ],
    actions,
  } as PermissionCatalog;
  const none = matrixFromCatalog(catalog, {});
  const workItems: PermissionResource[] = [
    'work_items',
    'internal_comments',
    'attachments',
    'initiatives',
    'global_initiatives',
  ];

  it('grants a level with every action before it and takes away the ones after', () => {
    const edit = withLevel(catalog, none, ['work_items'], 'edit');
    assert.deepEqual(edit.work_items, { read: true, create: true, edit: true, delete: false });
    assert.deepEqual(edit.initiatives, none.initiatives);
    const view = withLevel(catalog, edit, ['work_items'], 'read');
    assert.deepEqual(view.work_items, { read: true, create: false, edit: false, delete: false });
    assert.deepEqual(withLevel(catalog, edit, ['work_items'], 'none'), none);
  });

  it('gives internal comments and files with editing work items, not with reading them', () => {
    const held = (role: Permissions) =>
      (['internal_comments', 'attachments'] as const).map((key) =>
        actions.filter((action) => role[key][action as keyof ResourcePermissions]),
      );
    const levels = [
      ['none', [[], []]],
      ['read', [[], []]],
      ['create', [[], []]],
      [
        'edit',
        [
          ['read', 'create'],
          ['create', 'edit'],
        ],
      ],
      [
        'delete',
        [
          ['read', 'create'],
          ['create', 'edit', 'delete'],
        ],
      ],
    ] as const;
    for (const [level, expected] of levels) {
      assert.deepEqual(held(withLevel(catalog, none, workItems, level)), expected);
      assert.deepEqual(held(withLevel(catalog, none, ['work_items'], level)), expected);
    }
    const editor = withLevel(catalog, none, ['work_items'], 'edit');
    assert.deepEqual(held(withLevel(catalog, editor, ['work_items'], 'read')), [[], []]);
  });

  it('keeps what a role was given besides while editing work items does not change', () => {
    const client = withLevel(
      catalog,
      withLevel(catalog, none, ['work_items'], 'read'),
      ['attachments'],
      'create',
    );
    assert.deepEqual(
      withLevel(catalog, client, ['work_items'], 'create').attachments,
      client.attachments,
    );
    assert.equal(accessLevel(catalog, client, workItems), null);
    assert.deepEqual(withLevel(catalog, client, workItems, 'read').attachments, none.attachments);
    const editor = withLevel(catalog, none, ['work_items'], 'edit');
    const closed = withLevel(catalog, editor, ['internal_comments', 'attachments'], 'none');
    const deleting = withLevel(catalog, closed, ['work_items'], 'delete');
    assert.deepEqual(deleting.internal_comments, none.internal_comments);
    assert.deepEqual(deleting.attachments, none.attachments);
  });

  it('takes the sections of work items away with the work items', () => {
    const role = withLevel(
      catalog,
      none,
      ['work_items', 'views', 'cycles', 'team_cycles', 'dashboards'],
      'edit',
    );
    assert.deepEqual(withLevel(catalog, role, ['work_items'], 'none'), none);
    assert.deepEqual(withLevel(catalog, role, ['work_items'], 'read').views, role.views);
    const withoutViews = withLevel(catalog, role, ['views'], 'none');
    assert.deepEqual(withoutViews.work_items, role.work_items);
  });

  it('lets a role that is given a section of work items read them', () => {
    for (const section of ['views', 'cycles', 'team_cycles', 'dashboards'] as const) {
      const role = withLevel(catalog, none, [section], 'edit');
      assert.equal(accessLevel(catalog, role, [section]), 'edit');
      assert.equal(accessLevel(catalog, role, ['work_items']), 'read');
    }
    const editor = withLevel(catalog, none, ['work_items'], 'edit');
    assert.deepEqual(withLevel(catalog, editor, ['views'], 'read').work_items, editor.work_items);
  });

  it('tells what a level changes besides the resources it is set on', () => {
    const change = (role: Permissions, resources: PermissionResource[], level: AccessLevel) =>
      linkedChanges(catalog, role, resources, level);
    assert.deepEqual(change(none, ['views'], 'read'), { opens: ['work_items'], closes: [] });
    assert.deepEqual(change(none, workItems, 'read'), { opens: [], closes: [] });
    assert.deepEqual(change(none, ['work_items'], 'edit'), {
      opens: ['internal_comments'],
      closes: [],
    });
    const role = withLevel(catalog, none, ['views', 'cycles', 'agent_usage'], 'read');
    assert.deepEqual(change(role, ['views'], 'edit'), { opens: [], closes: [] });
    assert.deepEqual(change(role, ['work_items', 'views'], 'none'), {
      opens: [],
      closes: ['cycles'],
    });
  });

  it('puts a resource without the action on the highest level it has below it', () => {
    const all: PermissionResource[] = ['workflow_config', 'agent_usage', 'danger_zone'];
    const at = withLevel(catalog, none, all, 'create');
    assert.equal(accessLevel(catalog, at, ['workflow_config']), 'read');
    assert.equal(accessLevel(catalog, at, ['agent_usage']), 'read');
    assert.equal(accessLevel(catalog, at, ['danger_zone']), 'read');
    assert.deepEqual(outOfOrder(catalog, withLevel(catalog, none, all, 'delete')), []);
  });

  it('reads back the level of a group it was set on', () => {
    for (const level of levelOptions(catalog, workItems)) {
      assert.equal(
        accessLevel(catalog, withLevel(catalog, none, workItems, level), workItems),
        level,
      );
    }
  });

  it('has no level for a group on different ones', () => {
    const mixed = withLevel(catalog, none, ['work_items'], 'delete');
    assert.equal(accessLevel(catalog, mixed, workItems), null);
  });

  it('offers only the levels the resources support', () => {
    assert.deepEqual(levelOptions(catalog, ['workflow_config']), ['none', 'read', 'edit']);
    assert.deepEqual(levelOptions(catalog, ['workflow_config', 'danger_zone']), [
      'none',
      'read',
      'edit',
      'delete',
    ]);
  });

  it('tells what is read with another resource', () => {
    const reader = withLevel(catalog, none, ['initiatives'], 'read');
    assert.equal(readsWithoutGrant(reader, 'global_initiatives'), true);
    assert.equal(readsWithoutGrant(none, 'global_initiatives'), false);
    assert.equal(readsWithoutGrant(reader, 'work_items'), false);
  });

  it('sums up the groups a role changes and those it only views', () => {
    const role = withLevel(
      catalog,
      withLevel(catalog, none, ['work_items'], 'create'),
      ['initiatives', 'danger_zone'],
      'read',
    );
    assert.deepEqual(accessSummary(catalog, role), { change: ['workItems'], view: ['dangerZone'] });
  });
});

describe('what the API refuses to save', () => {
  const catalog = {
    resources: [
      { key: 'work_items', actions: ['read', 'create', 'edit', 'delete'] },
      { key: 'views', actions: ['read', 'create', 'edit', 'delete'], needsWorkItems: true },
      { key: 'dashboards', actions: ['read', 'create', 'edit', 'delete'], needsWorkItems: true },
      { key: 'danger_zone', actions: ['read', 'delete'] },
      { key: 'repositories', actions: ['edit'] },
    ],
    actions: ['read', 'create', 'edit', 'delete'],
  } as PermissionCatalog;
  const gaps = (source: unknown) => outOfOrder(catalog, matrixFromCatalog(catalog, source));

  it('names the resources that grant an action without one before it', () => {
    assert.deepEqual(gaps({ work_items: { read: true, edit: true }, danger_zone: {} }), [
      'work_items',
    ]);
    assert.deepEqual(gaps({ danger_zone: { delete: true } }), ['danger_zone']);
  });

  it('names what needs work items in a role that does not read them', () => {
    const missing = (source: unknown) =>
      missingWorkItems(catalog, matrixFromCatalog(catalog, source));
    const role = {
      views: { read: true },
      dashboards: { read: true },
      repositories: { edit: true },
    };
    assert.deepEqual(missing(role), ['views', 'dashboards']);
    assert.deepEqual(missing({ ...role, work_items: { read: true } }), []);
  });

  it('skips the actions a resource does not support', () => {
    assert.deepEqual(
      gaps({ danger_zone: { read: true, delete: true }, repositories: { edit: true } }),
      [],
    );
  });
});
