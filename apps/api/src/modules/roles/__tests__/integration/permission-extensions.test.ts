import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole, listProjectRoles } from '#tests/helpers/roles';
import { setPermissionExtensions } from '#shared/permissions';

type Matrix = Record<string, Record<string, boolean>>;

describe('permission extensions', () => {
  let owner: Api;

  beforeEach(async () => {
    await resetDb();
    owner = authedApi((await signUpTestUser()).cookie);
    await createProject(owner, { key: 'MKT', name: 'Marketing' });
  });

  afterEach(() => setPermissionExtensions());

  it('lists the resource in the catalog with its place and what a role holds of it', async () => {
    setPermissionExtensions([
      { resource: 'agent_extra', after: 'ai_agents', from: 'ai_agents' },
      { resource: 'doc_extra', before: 'documents', actions: ['read', 'edit'], grants: ['read'] },
    ]);
    const { data } = await owner['permission-catalog'].get();
    const keys = data!.resources.map((one) => one.key);
    expect(keys[keys.indexOf('ai_agents') + 1]).toBe('agent_extra');
    expect(keys[keys.indexOf('documents') - 1]).toBe('doc_extra');
    expect(data!.resources.find((one) => one.key === 'agent_extra')).toMatchObject({
      after: 'ai_agents',
      from: 'ai_agents',
      actions: ['read', 'create', 'edit', 'delete'],
    });
    expect(data!.resources.find((one) => one.key === 'doc_extra')).toMatchObject({
      before: 'documents',
      grants: ['read'],
      actions: ['read', 'edit'],
    });
  });

  it('reads a role saved before the resource as its extension says', async () => {
    const created = await createRole(owner, 'MKT', {
      name: 'Agents',
      permissions: { ai_agents: { read: true }, documents: { read: true } },
    });
    setPermissionExtensions([
      { resource: 'agent_extra', after: 'ai_agents', from: 'ai_agents' },
      { resource: 'doc_extra', after: 'documents' },
    ]);
    const roles = await listProjectRoles(owner, 'MKT');
    const role = roles.data!.find((one) => one.id === created.data!.id)!;
    expect((role.permissions as Matrix).agent_extra.read).toBe(true);
    expect((role.permissions as Matrix).doc_extra.read).toBe(false);
  });

  it('keeps what a role saves of the resource', async () => {
    setPermissionExtensions([{ resource: 'agent_extra', after: 'ai_agents', from: 'ai_agents' }]);
    const created = await createRole(owner, 'MKT', {
      name: 'Extra',
      permissions: { agent_extra: { read: true, create: true, edit: true } },
    });
    const permissions = created.data!.permissions as Matrix;
    expect(permissions.agent_extra.edit).toBe(true);
    expect(permissions.ai_agents.edit).toBe(false);
  });
});
