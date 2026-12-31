import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { agentSchedule, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { setCredentialChecker } from '#modules/agents/integrations/credential-check';
import { setEmailBaselineReader } from '../../email-baseline';

const schedules = (api: Api, projectKey = 'MKT') => api.projects({ projectKey })['agent-schedules'];

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const agent = (
    await createAgent(asOwner, 'MKT', {
      name: 'Mail Assistant',
      username: 'mailbot',
      kind: 'internal',
    })
  ).data!.agent;
  return { owner, asOwner, teamId: project.teamId, started: columns[0]!, agent };
}

async function addEmailCredential(
  api: Api,
  teamId: number,
  opts: { label?: string; address?: string; imapHost?: string } = {},
) {
  const res = await api.teams({ teamId }).integrations.post({
    integrationKey: 'email',
    label: opts.label ?? 'Support inbox',
    credential: {
      address: opts.address ?? 'support@example.com',
      password: 'app-password',
      imapHost: opts.imapHost ?? 'imap.example.com',
    },
  });
  return res.data!;
}

async function addOutlookCredential(api: Api, teamId: number, label = 'Microsoft inbox') {
  const res = await api.teams({ teamId }).integrations.post({
    integrationKey: 'outlook',
    label,
    credential: {
      address: 'support@contoso.com',
      tenantId: 'tenant-1',
      clientId: 'client-1',
      clientSecret: 'secret-1',
    },
  });
  return res.data!;
}

describe('email agent schedules', () => {
  beforeEach(async () => {
    await resetDb();
    setEmailBaselineReader(async () => null);
    setCredentialChecker(async () => 'unknown');
  });

  afterEach(() => {
    setEmailBaselineReader(async () => null);
  });

  it('creates an email schedule for Email and Microsoft 365 Mail credentials and lists it', async () => {
    const { asOwner, teamId, agent } = await setup();
    const emailCred = await addEmailCredential(asOwner, teamId, { label: 'Support inbox' });
    const outlookCred = await addOutlookCredential(asOwner, teamId, 'M365 inbox');

    const created = await schedules(asOwner).post({
      agentId: agent.id,
      name: 'Turn emails into issues',
      type: 'email',
      credentialId: emailCred.id,
      prompt: 'Create an issue from each support email.',
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      type: 'email',
      prompt: 'Create an issue from each support email.',
      cron: null,
      nextRunAt: null,
      columnId: null,
      credentialId: emailCred.id,
      credentialLabel: 'Support inbox',
      credentialIntegrationKey: 'email',
      delaySec: 0,
      status: 'active',
    });

    const outlookSchedule = await schedules(asOwner).post({
      agentId: agent.id,
      name: 'Microsoft mail triage',
      type: 'email',
      credentialId: outlookCred.id,
    });
    expect(outlookSchedule.status).toBe(201);
    expect(outlookSchedule.data).toMatchObject({
      type: 'email',
      prompt: '',
      credentialId: outlookCred.id,
      credentialLabel: 'M365 inbox',
      credentialIntegrationKey: 'outlook',
    });

    const filtered = await schedules(asOwner).get({ query: { type: 'email' } });
    expect(filtered.status).toBe(200);
    expect(filtered.data?.items).toHaveLength(2);
  });

  it('stores the mailbox baseline on creation when reachable, and defers to worker when unreachable', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);

    setEmailBaselineReader(async () => ({ uidValidity: '777', lastUid: 42 }));
    const baselined = await schedules(asOwner).post({
      agentId: agent.id,
      name: 'With baseline',
      type: 'email',
      credentialId: cred.id,
    });
    expect(baselined.status).toBe(201);
    const [row1] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, baselined.data!.id));
    expect(row1).toMatchObject({ emailUidValidity: '777', emailLastUid: 42 });
    expect(row1!.emailNextCheckAt!.getTime()).toBeGreaterThan(Date.now() + 30_000);

    setEmailBaselineReader(async () => null);
    const deferred = await schedules(asOwner).post({
      agentId: agent.id,
      name: 'Offline create',
      type: 'email',
      credentialId: cred.id,
    });
    expect(deferred.status).toBe(201);
    const [row2] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, deferred.data!.id));
    expect(row2).toMatchObject({ emailUidValidity: null, emailLastUid: null });
    expect(row2!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
  });

  it('refuses missing, non-email, or foreign-team credentials and incompatible trigger fields', async () => {
    const { asOwner, teamId, started, agent } = await setup();
    const emailCred = await addEmailCredential(asOwner, teamId);
    const jinaCred = (
      await asOwner.teams({ teamId }).integrations.post({
        integrationKey: 'jina',
        credential: { apiKey: 'jina-secret' },
      })
    ).data!;

    // Another user + team with its own email credential.
    const other = await signUpTestUser({ name: 'Other' });
    const asOther = authedApi(other.cookie);
    const otherProject = (await createProject(asOther, { key: 'OTH', name: 'Other' })).data!;
    const foreignCred = await addEmailCredential(asOther, otherProject.teamId);

    expect(
      (await schedules(asOwner).post({ agentId: agent.id, name: 'No cred', type: 'email' })).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'Jina',
          type: 'email',
          credentialId: jinaCred.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'Foreign',
          type: 'email',
          credentialId: foreignCred.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'With cron',
          type: 'email',
          credentialId: emailCred.id,
          cron: '0 9 * * *',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'With column',
          type: 'email',
          credentialId: emailCred.id,
          columnId: started.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'With delay',
          type: 'email',
          credentialId: emailCred.id,
          delaySec: 60,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'Cron with cred',
          type: 'cron',
          prompt: 'Run',
          cron: '0 9 * * *',
          credentialId: emailCred.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await schedules(asOwner).post({
          agentId: agent.id,
          name: 'Status with cred',
          type: 'status',
          columnId: started.id,
          credentialId: emailCred.id,
        })
      ).status,
    ).toBe(400);

    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Valid',
        type: 'email',
        credentialId: emailCred.id,
      })
    ).data!;
    expect((await schedules(asOwner)({ scheduleId: created.id }).run.post()).status).toBe(400);
    expect(
      (
        await schedules(asOwner)({ scheduleId: created.id }).patch({
          credentialId: foreignCred.id,
        })
      ).status,
    ).toBe(400);
  });

  it('preserves watermark on prompt edits and password rotation, and resets it when switching mailboxes', async () => {
    const { asOwner, teamId, agent } = await setup();
    const credA = await addEmailCredential(asOwner, teamId, {
      label: 'A',
      address: 'a@example.com',
    });
    const credB = await addEmailCredential(asOwner, teamId, {
      label: 'B',
      address: 'b@example.com',
    });

    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 25 }));
    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId: credA.id,
      })
    ).data!;

    // Editing prompt keeps watermark intact.
    await schedules(asOwner)({ scheduleId: created.id }).patch({ prompt: 'Updated task' });
    let [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 25 });

    // Rotating the password on the same mailbox keeps watermark intact and schedules immediate check.
    await asOwner
      .teams({ teamId })
      .integrations({ credentialId: credA.id })
      .patch({ credential: { password: 'new-app-password' } });
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 25 });
    expect(row!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);

    // Changing the mailbox address on the credential resets the watermark.
    await asOwner
      .teams({ teamId })
      .integrations({ credentialId: credA.id })
      .patch({ credential: { address: 'other@example.com', password: 'new-app-password' } });
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });

    // Switching schedule to another credential re-baselines against the new credential.
    setEmailBaselineReader(async () => ({ uidValidity: '200', lastUid: 9 }));
    const switched = await schedules(asOwner)({ scheduleId: created.id }).patch({
      credentialId: credB.id,
    });
    expect(switched.status).toBe(200);
    expect(switched.data).toMatchObject({ credentialId: credB.id, credentialLabel: 'B' });
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: '200', emailLastUid: 9 });
  });

  it('keeps the watermark when a mailbox change is refused for an overlapping credential save', async () => {
    const { asOwner, teamId, agent } = await setup();
    const { id: credentialId } = await addEmailCredential(asOwner, teamId);
    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 25 }));
    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId,
      })
    ).data!;
    const credential = asOwner.teams({ teamId }).integrations({ credentialId });

    const checking = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    setCredentialChecker(async (_key, config) => {
      if (config.address === 'other@example.com') {
        checking.resolve();
        await released.promise;
      }
      return 'unknown';
    });
    const stale = credential.patch({
      credential: { address: 'other@example.com', password: 'app-password' },
    });
    await checking.promise;
    const rotated = await credential.patch({ credential: { password: 'new-app-password' } });
    released.resolve();

    expect(rotated.status).toBe(200);
    expect((await stale).status).toBe(409);
    const [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 25 });
  });

  it('deletes the email schedule when its credential is deleted and copies it with a fresh watermark', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);

    setEmailBaselineReader(async () => ({ uidValidity: '500', lastUid: 10 }));
    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId: cred.id,
        prompt: 'Triage.',
      })
    ).data!;

    const copied = await asOwner.projects({ projectKey: 'MKT' }).copy.post({
      key: 'DST',
      name: 'Destination',
      include: { schedules: true },
    });
    expect(copied.status).toBe(201);
    const dstSchedules = (await schedules(asOwner, 'DST').get()).data!.items;
    expect(dstSchedules).toHaveLength(1);
    expect(dstSchedules[0]).toMatchObject({
      type: 'email',
      credentialId: cred.id,
      prompt: 'Triage.',
    });
    const [copiedRow] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, dstSchedules[0]!.id));
    expect(copiedRow).toMatchObject({ emailUidValidity: null, emailLastUid: null });

    await asOwner.teams({ teamId }).integrations({ credentialId: cred.id }).delete();
    expect((await schedules(asOwner, 'MKT').get()).data!.items).toEqual([]);
    expect((await schedules(asOwner, 'DST').get()).data!.items).toEqual([]);
    expect(created.id).toBeGreaterThan(0);
  });

  it('enforces schedule permissions on email triggers', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);
    const readerRole = (
      await createRole(asOwner, 'MKT', {
        name: 'Schedule reader',
        permissions: { agent_schedules: { read: true } },
      })
    ).data!;
    const asReader = await addProjectMember(asOwner, 'MKT', readerRole.id);
    const outsider = await signUpTestUser({ name: 'Outsider' });
    const asOutsider = authedApi(outsider.cookie);

    expect(
      (
        await schedules(asReader).post({
          agentId: agent.id,
          name: 'Denied',
          type: 'email',
          credentialId: cred.id,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await schedules(asOutsider).post({
          agentId: agent.id,
          name: 'Denied',
          type: 'email',
          credentialId: cred.id,
        })
      ).status,
    ).toBe(403);

    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId: cred.id,
      })
    ).data!;
    expect((await schedules(asReader).get()).data!.items).toHaveLength(1);
    expect(
      (await schedules(asReader)({ scheduleId: created.id }).patch({ name: 'X' })).status,
    ).toBe(403);
    expect((await schedules(asReader)({ scheduleId: created.id }).delete()).status).toBe(403);
    expect((await schedules(asOutsider).get()).status).toBe(403);
  });

  it('requires team integrations read permission to bind or switch a mailbox on an email trigger', async () => {
    const { asOwner, teamId, agent } = await setup();
    const credA = await addEmailCredential(asOwner, teamId, {
      label: 'Private inbox',
      address: 'private@example.com',
    });
    const credB = await addEmailCredential(asOwner, teamId, {
      label: 'Other inbox',
      address: 'other@example.com',
    });

    const schedulesOnlyRole = (
      await createRole(asOwner, 'MKT', {
        name: 'Schedule manager',
        permissions: {
          agent_schedules: { read: true, create: true, edit: true, delete: true },
        },
      })
    ).data!;
    const asSchedulesOnly = await addProjectMember(asOwner, 'MKT', schedulesOnlyRole.id);

    // Without integrations rights, creating an email trigger is refused.
    expect(
      (
        await schedules(asSchedulesOnly).post({
          agentId: agent.id,
          name: 'Unauthorized mailbox read',
          type: 'email',
          credentialId: credA.id,
        })
      ).status,
    ).toBe(403);

    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Owner inbox',
        type: 'email',
        credentialId: credA.id,
      })
    ).data!;

    // Editing non-mailbox fields (or re-sending the unchanged credentialId) still works.
    expect(
      (
        await schedules(asSchedulesOnly)({ scheduleId: created.id }).patch({
          name: 'Renamed inbox',
          prompt: 'Updated task',
          credentialId: credA.id,
        })
      ).status,
    ).toBe(200);

    // Switching to another mailbox without integrations rights is refused.
    expect(
      (
        await schedules(asSchedulesOnly)({ scheduleId: created.id }).patch({
          credentialId: credB.id,
        })
      ).status,
    ).toBe(403);

    // With integrations read + schedule rights, binding and switching a mailbox succeeds.
    const withIntegrationsRole = (
      await createRole(asOwner, 'MKT', {
        name: 'Schedule and integration reader',
        permissions: {
          agent_schedules: { read: true, create: true, edit: true, delete: true },
          integrations: { read: true },
        },
      })
    ).data!;
    const asAllowed = await addProjectMember(asOwner, 'MKT', withIntegrationsRole.id);

    const allowedCreate = await schedules(asAllowed).post({
      agentId: agent.id,
      name: 'Allowed inbox',
      type: 'email',
      credentialId: credA.id,
    });
    expect(allowedCreate.status).toBe(201);
    expect(
      (
        await schedules(asAllowed)({ scheduleId: allowedCreate.data!.id }).patch({
          credentialId: credB.id,
        })
      ).status,
    ).toBe(200);
  });

  it('re-baselines on resume, deferred activation, project unarchive, and agent re-attach', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);

    // 1. Active -> pause -> resume re-baselines to the mailbox tip at resume time.
    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 25 }));
    const active = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Pause and resume',
        type: 'email',
        credentialId: cred.id,
      })
    ).data!;

    expect(
      (await schedules(asOwner)({ scheduleId: active.id }).patch({ status: 'paused' })).status,
    ).toBe(200);

    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 30 }));
    expect(
      (await schedules(asOwner)({ scheduleId: active.id }).patch({ status: 'active' })).status,
    ).toBe(200);
    let [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, active.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 30 });

    // 2. Created paused -> activated later re-baselines at activation time.
    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 40 }));
    const startedPaused = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Created paused',
        type: 'email',
        credentialId: cred.id,
        status: 'paused',
      })
    ).data!;
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, startedPaused.id));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });

    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 55 }));
    expect(
      (await schedules(asOwner)({ scheduleId: startedPaused.id }).patch({ status: 'active' }))
        .status,
    ).toBe(200);
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, startedPaused.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 55 });

    // 3. Archiving and unarchiving the project resets active email watermarks so the worker re-baselines.
    const projectId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.id;
    expect((await asOwner.teams({ teamId }).projects({ projectId }).archive.post()).status).toBe(
      200,
    );
    expect((await asOwner.teams({ teamId }).projects({ projectId }).restore.post()).status).toBe(
      200,
    );
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, active.id));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });
    expect(row!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);

    // 4. Detaching and re-attaching the agent resets active email watermarks.
    await db
      .update(agentSchedule)
      .set({ emailUidValidity: '100', emailLastUid: 60 })
      .where(eq(agentSchedule.id, active.id));
    expect(
      (
        await asOwner
          .teams({ teamId })
          ['ai-agents']({ agentId: agent.id })
          .projects.put({ projectIds: [] })
      ).status,
    ).toBe(200);
    expect(
      (
        await asOwner
          .teams({ teamId })
          ['ai-agents']({ agentId: agent.id })
          .projects.put({ projectIds: [projectId] })
      ).status,
    ).toBe(200);
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, active.id));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });
    expect(row!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);

    // Also when re-attached via the project members route.
    await db
      .update(agentSchedule)
      .set({ emailUidValidity: '100', emailLastUid: 70 })
      .where(eq(agentSchedule.id, active.id));
    expect(
      (
        await asOwner
          .teams({ teamId })
          ['ai-agents']({ agentId: agent.id })
          .projects.put({ projectIds: [] })
      ).status,
    ).toBe(200);
    expect(
      (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .members.post({ userId: agent.userId, role: 'member' })
      ).status,
    ).toBe(204);
    [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, active.id));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });
  });

  it('re-baselines a trigger moved off an agent that left the project, and no other', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);
    const other = (
      await createAgent(asOwner, 'MKT', {
        name: 'Second Assistant',
        username: 'mailbot2',
        kind: 'internal',
      })
    ).data!.agent;
    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 25 }));
    const { id: scheduleId } = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId: cred.id,
      })
    ).data!;
    const moveTo = (agentId: number) => schedules(asOwner)({ scheduleId }).patch({ agentId });
    const watermark = async () =>
      (await db.select().from(agentSchedule).where(eq(agentSchedule.id, scheduleId)))[0]!
        .emailLastUid;

    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 29 }));
    expect((await moveTo(other.id)).status).toBe(200);
    expect(await watermark()).toBe(25);

    await asOwner
      .teams({ teamId })
      ['ai-agents']({ agentId: other.id })
      .projects.put({ projectIds: [] });
    expect((await moveTo(agent.id)).status).toBe(200);
    expect(await watermark()).toBe(29);
  });

  it('keeps the watermark when a project that is not archived is restored', async () => {
    const { asOwner, teamId, agent } = await setup();
    const cred = await addEmailCredential(asOwner, teamId);
    setEmailBaselineReader(async () => ({ uidValidity: '100', lastUid: 25 }));
    const created = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Inbox',
        type: 'email',
        credentialId: cred.id,
      })
    ).data!;

    const { projectId } = created;
    const restored = await asOwner.teams({ teamId }).projects({ projectId }).restore.post();
    expect(restored.status).toBe(200);
    const [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, created.id));
    expect(row).toMatchObject({ emailUidValidity: '100', emailLastUid: 25 });
  });
});
