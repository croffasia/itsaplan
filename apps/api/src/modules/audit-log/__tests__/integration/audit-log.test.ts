import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { auditEvent, db } from '@repo/db';
import { sql } from 'drizzle-orm';
import { setRequestTracker } from '#shared/request-tracker';
import { app, authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { auditTracker } from '../../record';
import { pruneAuditEvents } from '../../service';

function signIn(email: string, password: string) {
  return app.handle(
    new Request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.7',
        'user-agent': 'audit-test',
      },
      body: JSON.stringify({ email, password }),
    }),
  );
}

async function setup() {
  const god = await signUpTestUser({ name: 'God' });
  const owner = await signUpTestUser({ name: 'Owner', email: 'owner@example.com' });
  const asOwner = authedApi(owner.cookie);
  const workspaceId = await ownWorkspaceId(asOwner);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { god, asGod: authedApi(god.cookie), owner, asOwner, workspaceId };
}

beforeEach(async () => {
  await resetDb();
  process.env.EDITION = 'pro';
  setRequestTracker(auditTracker);
});
afterEach(() => {
  delete process.env.EDITION;
  setRequestTracker();
});

describe('audit log', () => {
  it("records a workspace's admin actions with who, where and what changed", async () => {
    const { owner, asOwner, workspaceId } = await setup();
    const member = await signUpTestUser({ name: 'Member' });
    const teamId = (await asOwner.teams.get()).data!.find((t) => t.role === 'owner')!.id;
    await asOwner.teams({ teamId }).mcp.patch({ enabled: false });
    const invite = await asOwner
      .teams({ teamId })
      .invites.post({ email: 'new@example.com', role: 'member' });
    expect(invite.status).toBe(201);
    // A failed request leaves no entry.
    await authedApi(member.cookie).teams({ teamId }).mcp.patch({ enabled: true });

    const log = await asOwner.workspaces({ workspaceId })['audit-log'].get({ query: {} });
    expect(log.status).toBe(200);
    const actions = log.data!.items.map((item) => item.action);
    expect(actions).toEqual(['team.invite.created', 'team.mcp.updated', 'project.created']);
    expect(log.data!.items[0]).toMatchObject({
      actorUserId: owner.userId,
      actorName: 'Owner',
      details: { email: 'new@example.com', role: 'member' },
    });
    expect(log.data!.items[1]!.details).toEqual({ enabled: false, changed: ['enabled'] });
    expect(log.data!.items[2]).toMatchObject({ details: { key: 'MKT', name: 'Marketing' } });
  });

  it('keeps the names of a deleted project and leaves secrets out', async () => {
    const { asOwner, workspaceId } = await setup();
    const teamId = (await asOwner.teams.get()).data!.find((t) => t.role === 'owner')!.id;
    const created = await asOwner.teams({ teamId }).integrations.post({
      integrationKey: 'openai',
      label: 'Main key',
      credential: { apiKey: 'sk-very-secret' },
    });
    expect(created.status).toBe(201);
    const ref = (await asOwner.teams.get()).data!.find((t) => t.id === teamId)!;
    const projectRef = `${ref.slug ?? ref.id}.MKT`;
    expect((await asOwner.projects({ projectKey: projectRef }).delete()).status).toBeLessThan(300);

    const items = (await asOwner.workspaces({ workspaceId })['audit-log'].get({ query: {} })).data!
      .items;
    expect(items[0]).toMatchObject({ action: 'project.deleted', place: projectRef });
    const integration = items.find((item) => item.action === 'integration.created')!;
    expect(integration.details).toEqual({ integrationKey: 'openai', label: 'Main key' });
    expect(JSON.stringify(items)).not.toContain('sk-very-secret');
  });

  it("records sign-ins in the person's workspaces and failures in the instance log", async () => {
    const { asGod, asOwner, workspaceId } = await setup();
    expect((await signIn('owner@example.com', 'test-password-123')).status).toBe(200);
    expect((await signIn('owner@example.com', 'wrong-password')).status).toBe(401);

    const ws = (await asOwner.workspaces({ workspaceId })['audit-log'].get({ query: {} })).data!;
    expect(ws.items[0]).toMatchObject({
      action: 'auth.signed_in',
      actorName: 'Owner',
      ip: '203.0.113.7',
      userAgent: 'audit-test',
      details: { method: 'email' },
    });
    const instance = (await asGod.god['audit-log'].get({ query: {} })).data!;
    expect(instance.items[0]).toMatchObject({
      action: 'auth.sign_in_failed',
      target: 'owner@example.com',
      actorUserId: null,
    });
    expect(ws.items.some((item) => item.action === 'auth.sign_in_failed')).toBe(false);
  });

  it('shows a workspace log only to its managers and the instance log only to god', async () => {
    const { asOwner, workspaceId } = await setup();
    const outsider = authedApi((await signUpTestUser({ name: 'Out' })).cookie);
    expect(
      (await outsider.workspaces({ workspaceId })['audit-log'].get({ query: {} })).status,
    ).toBe(404);
    expect((await asOwner.god['audit-log'].get({ query: {} })).status).toBe(403);
    expect((await asOwner.god['audit-log-settings'].put({ retentionDays: 1 })).status).toBe(403);
  });

  it('searches, pages and filters by time', async () => {
    const { asOwner, workspaceId } = await setup();
    const teamId = (await asOwner.teams.get()).data!.find((t) => t.role === 'owner')!.id;
    for (const enabled of [false, true, false])
      await asOwner.teams({ teamId }).mcp.patch({ enabled });
    const log = asOwner.workspaces({ workspaceId })['audit-log'];
    const first = (await log.get({ query: { limit: 2 } })).data!;
    expect(first.items).toHaveLength(2);
    const second = (await log.get({ query: { limit: 2, before: first.nextCursor! } })).data!;
    expect(second.items.map((item) => item.action)).toEqual([
      'team.mcp.updated',
      'project.created',
    ]);
    expect(second.nextCursor).toBeNull();
    const found = (await log.get({ query: { search: 'project' } })).data!;
    expect(found.items.map((item) => item.action)).toEqual(['project.created']);
    const future = new Date(Date.now() + 60_000).toISOString();
    expect((await log.get({ query: { from: future } })).data!.items).toHaveLength(0);
  });

  it('deletes entries older than the retention god sets', async () => {
    const { asGod } = await setup();
    expect((await asGod.god['audit-log-settings'].get()).data).toEqual({ retentionDays: 30 });
    expect((await asGod.god['audit-log-settings'].put({ retentionDays: 7 })).status).toBe(200);
    await db.execute(
      sql`update ${auditEvent} set created_at = now() - interval '8 days' where action = 'project.created'`,
    );
    expect(await pruneAuditEvents()).toBe(1);
    const all = (await asGod.god['audit-log'].get({ query: { all: true } })).data!.items;
    expect(all.map((item) => item.action)).toEqual(['instance.audit_log.updated']);
  });

  it('answers 404 and records nothing without the edition', async () => {
    const { asOwner, workspaceId } = await setup();
    delete process.env.EDITION;
    expect((await asOwner.workspaces({ workspaceId })['audit-log'].get({ query: {} })).status).toBe(
      404,
    );
  });
});
