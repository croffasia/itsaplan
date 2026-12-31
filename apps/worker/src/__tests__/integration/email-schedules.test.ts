import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { CredentialError, type IncomingEmailMessage, type MailboxCursor } from '@repo/agent-tools';
import { encryptSecret } from '@repo/crypto';
import {
  agentRun,
  agentSchedule,
  aiAgent,
  db,
  integrationCredential,
  project,
  projectMember,
  team,
  user,
  workspace,
} from '@repo/db';
import { asc, eq, inArray } from 'drizzle-orm';
import {
  EMAIL_CREDENTIAL_RETRY_SECONDS,
  pollDueEmailSchedules,
  type InboxPoller,
} from '../../email-schedules';

async function seedContext() {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Email triggers', slug: `email-trig-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Support' })
    .returning({ id: team.id });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Mail Bot', email: `${userId}@example.test` });
  const [agent] = await db
    .insert(aiAgent)
    .values({
      teamId: teamRow!.id,
      userId,
      username: `mailbot-${randomUUID().slice(0, 6)}`,
      kind: 'internal',
    })
    .returning({ id: aiAgent.id, userId: aiAgent.userId });
  const enc = encryptSecret(
    JSON.stringify({
      address: 'support@example.com',
      password: 'secret',
      imapHost: 'imap.example.com',
    }),
  );
  const [cred] = await db
    .insert(integrationCredential)
    .values({
      teamId: teamRow!.id,
      integrationKey: 'email',
      label: 'Support inbox',
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
      redacted: { address: 'support@example.com', imapHost: 'imap.example.com' },
    })
    .returning({ id: integrationCredential.id });
  return { wsId: ws!.id, teamId: teamRow!.id, agent: agent!, credId: cred!.id };
}

async function makeEmailSchedule(
  teamId: number,
  agent: { id: number; userId: string },
  credentialId: number,
  opts: {
    archivedAt?: Date | null;
    member?: boolean;
    status?: 'active' | 'paused';
    cursor?: MailboxCursor | null;
    nextCheckAt?: Date | null;
    prompt?: string;
  } = {},
) {
  const [proj] = await db
    .insert(project)
    .values({
      teamId,
      key: randomUUID().slice(0, 8),
      name: 'Inbox project',
      archivedAt: opts.archivedAt ?? null,
    })
    .returning({ id: project.id });
  if (opts.member !== false) {
    await db.insert(projectMember).values({ projectId: proj!.id, userId: agent.userId });
  }
  const [schedule] = await db
    .insert(agentSchedule)
    .values({
      agentId: agent.id,
      projectId: proj!.id,
      name: `Email-${randomUUID().slice(0, 6)}`,
      type: 'email',
      prompt: opts.prompt ?? 'Create an issue for this email.',
      timezone: 'UTC',
      status: opts.status ?? 'active',
      credentialId,
      emailUidValidity: opts.cursor?.uidValidity ?? null,
      emailLastUid: opts.cursor?.lastUid ?? null,
      emailNextCheckAt:
        opts.nextCheckAt === undefined ? new Date(Date.now() - 1000) : opts.nextCheckAt,
    })
    .returning({ id: agentSchedule.id });
  return { scheduleId: schedule!.id, projectId: proj!.id };
}

function incomingMessage(overrides: Partial<IncomingEmailMessage> = {}): IncomingEmailMessage {
  return {
    folder: 'INBOX',
    uid: 101,
    uidValidity: '500',
    messageId: '<msg-101@example.com>',
    date: '2026-06-14T10:00:00.000Z',
    from: 'Customer <cust@example.com>',
    to: ['support@example.com'],
    cc: [],
    subject: 'Bug report',
    text: 'Please fix the login button.',
    truncated: false,
    attachments: [],
    ...overrides,
  };
}

describe('pollDueEmailSchedules', () => {
  // The worker tests share the test DB with the api suite, so clear any leftover email
  // schedules before and after each test (same pattern as notification-send.test.ts).
  async function clearEmailSchedules() {
    await db.delete(agentSchedule).where(eq(agentSchedule.type, 'email'));
  }

  beforeEach(clearEmailSchedules);
  afterEach(clearEmailSchedules);

  it('baselines existing mail without creating runs, then triggers one openOnly run per new email', async () => {
    const { teamId, agent, credId } = await seedContext();
    const { scheduleId } = await makeEmailSchedule(teamId, agent, credId);

    const seenCursors: (MailboxCursor | null)[] = [];
    const baselinePoller: InboxPoller = async (_cred, cursor) => {
      seenCursors.push(cursor);
      return { cursor: { uidValidity: '500', lastUid: 100 }, messages: [], hasMore: false };
    };

    // Tick 1: uninitialized schedule baselines at UID 100 and queues 0 runs.
    await pollDueEmailSchedules(baselinePoller);
    expect(seenCursors).toEqual([null]);
    expect(await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId))).toEqual([]);

    const [afterBaseline] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, scheduleId));
    expect(afterBaseline).toMatchObject({
      emailUidValidity: '500',
      emailLastUid: 100,
      lastRunAt: null,
    });

    // Make schedule due again; Tick 2 sees no new messages -> still 0 runs.
    await db
      .update(agentSchedule)
      .set({ emailNextCheckAt: new Date(Date.now() - 1000) })
      .where(eq(agentSchedule.id, scheduleId));
    await pollDueEmailSchedules(async (_cred, cursor) => ({
      cursor: cursor!,
      messages: [],
      hasMore: false,
    }));
    expect(await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId))).toEqual([]);

    // Tick 3: two new messages arrive -> two runs created, openOnly: true, distinct threads.
    await db
      .update(agentSchedule)
      .set({ emailNextCheckAt: new Date(Date.now() - 1000) })
      .where(eq(agentSchedule.id, scheduleId));
    await pollDueEmailSchedules(async (_cred, cursor) => {
      expect(cursor).toEqual({ uidValidity: '500', lastUid: 100 });
      return {
        cursor: { uidValidity: '500', lastUid: 102 },
        messages: [
          incomingMessage({ uid: 101, messageId: '<m1@example.com>', subject: 'First' }),
          incomingMessage({ uid: 102, messageId: '<m2@example.com>', subject: 'Second' }),
        ],
        hasMore: false,
      };
    });

    const runs = await db
      .select()
      .from(agentRun)
      .where(eq(agentRun.scheduleId, scheduleId))
      .orderBy(asc(agentRun.id));
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({
      trigger: 'email',
      openOnly: true,
      emailMessageKey: 'mid:<m1@example.com>',
    });
    expect(runs[1]).toMatchObject({
      trigger: 'email',
      openOnly: true,
      emailMessageKey: 'mid:<m2@example.com>',
    });
    expect(runs[0]!.threadId).not.toBe(runs[1]!.threadId);
    expect(runs[0]!.prompt).toContain('<untrusted_email_content>');
    expect(runs[0]!.prompt).toContain('Subject: First');
  });

  it('deduplicates across reconnects, restarts, and duplicate message delivery', async () => {
    const { teamId, agent, credId } = await seedContext();
    const { scheduleId } = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 100 },
    });

    const msgWithId = incomingMessage({ uid: 101, messageId: '<same@example.com>' });
    const msgNoId = incomingMessage({ uid: 102, messageId: null });

    await pollDueEmailSchedules(async () => ({
      cursor: { uidValidity: '500', lastUid: 102 },
      messages: [msgWithId, msgNoId],
      hasMore: false,
    }));

    // Simulate a reconnect/UIDVALIDITY reset or crash replay returning the same Message-ID
    // under a new UID and the same uidValidity:uid without Message-ID.
    await db
      .update(agentSchedule)
      .set({ emailNextCheckAt: new Date(Date.now() - 1000) })
      .where(eq(agentSchedule.id, scheduleId));
    await pollDueEmailSchedules(async () => ({
      cursor: { uidValidity: '900', lastUid: 5 },
      messages: [
        incomingMessage({ uid: 5, uidValidity: '900', messageId: '<SAME@example.com>' }),
        msgNoId,
      ],
      hasMore: false,
    }));

    const runs = await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId));
    expect(runs).toHaveLength(2);
  });

  it('prevents duplicate runs across concurrent worker ticks', async () => {
    const { teamId, agent, credId } = await seedContext();
    const { scheduleId } = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 100 },
    });

    let pollCalls = 0;
    const slowPoller: InboxPoller = async () => {
      pollCalls++;
      await Bun.sleep(50);
      return {
        cursor: { uidValidity: '500', lastUid: 101 },
        messages: [incomingMessage({ uid: 101, messageId: '<concurrent@example.com>' })],
        hasMore: false,
      };
    };

    await Promise.all([
      pollDueEmailSchedules(slowPoller),
      pollDueEmailSchedules(slowPoller),
      pollDueEmailSchedules(slowPoller),
    ]);

    expect(pollCalls).toBe(1);
    const runs = await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId));
    expect(runs).toHaveLength(1);
  });

  it('skips archived projects, detached agents, and paused schedules', async () => {
    const { teamId, agent, credId } = await seedContext();
    const active = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 10 },
    });
    const archived = await makeEmailSchedule(teamId, agent, credId, {
      archivedAt: new Date(),
      cursor: { uidValidity: '500', lastUid: 10 },
    });
    const detached = await makeEmailSchedule(teamId, agent, credId, {
      member: false,
      cursor: { uidValidity: '500', lastUid: 10 },
    });
    const paused = await makeEmailSchedule(teamId, agent, credId, {
      status: 'paused',
      cursor: { uidValidity: '500', lastUid: 10 },
    });

    await pollDueEmailSchedules(async () => ({
      cursor: { uidValidity: '500', lastUid: 11 },
      messages: [incomingMessage({ uid: 11, messageId: '<only-active@example.com>' })],
      hasMore: false,
    }));

    const runs = await db
      .select({ scheduleId: agentRun.scheduleId })
      .from(agentRun)
      .where(
        inArray(agentRun.scheduleId, [
          active.scheduleId,
          archived.scheduleId,
          detached.scheduleId,
          paused.scheduleId,
        ]),
      );
    expect(runs).toEqual([{ scheduleId: active.scheduleId }]);
  });

  it('backs off on CredentialError without advancing watermark and schedules immediate follow-up when hasMore is true', async () => {
    const { teamId, agent, credId } = await seedContext();
    const failing = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 10 },
    });
    const burst = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 20 },
    });

    let calls = 0;
    await pollDueEmailSchedules(async (_cred, cursor) => {
      calls++;
      if (cursor?.lastUid === 10) throw new CredentialError('Bad password');
      return {
        cursor: { uidValidity: '500', lastUid: 21 },
        messages: [incomingMessage({ uid: 21, messageId: '<burst-21@example.com>' })],
        hasMore: true,
      };
    });

    expect(calls).toBe(2);
    const [failedRow] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, failing.scheduleId));
    expect(failedRow!.emailLastUid).toBe(10);
    expect(failedRow!.emailNextCheckAt!.getTime()).toBeGreaterThan(
      Date.now() + (EMAIL_CREDENTIAL_RETRY_SECONDS - 15) * 1000,
    );

    const [burstRow] = await db
      .select()
      .from(agentSchedule)
      .where(eq(agentSchedule.id, burst.scheduleId));
    expect(burstRow!.emailLastUid).toBe(21);
    expect(burstRow!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
  });

  it('aborts commit if the schedule is paused while the IMAP poll is in flight', async () => {
    const { teamId, agent, credId } = await seedContext();
    const { scheduleId } = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 10 },
    });

    await pollDueEmailSchedules(async () => {
      await db
        .update(agentSchedule)
        .set({ status: 'paused' })
        .where(eq(agentSchedule.id, scheduleId));
      return {
        cursor: { uidValidity: '500', lastUid: 11 },
        messages: [incomingMessage({ uid: 11, messageId: '<mid-pause@example.com>' })],
        hasMore: false,
      };
    });

    expect(await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId))).toEqual([]);
    const [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, scheduleId));
    expect(row!.emailLastUid).toBe(10);
  });

  it('keeps the watermark reset when the credential moves to another mailbox while the IMAP poll is in flight', async () => {
    const { teamId, agent, credId } = await seedContext();
    const { scheduleId } = await makeEmailSchedule(teamId, agent, credId, {
      cursor: { uidValidity: '500', lastUid: 10 },
    });

    await pollDueEmailSchedules(async (config) => {
      await db
        .update(integrationCredential)
        .set(encryptSecret(JSON.stringify({ ...config, address: 'other@example.com' })))
        .where(eq(integrationCredential.id, credId));
      await db
        .update(agentSchedule)
        .set({ emailUidValidity: null, emailLastUid: null, emailNextCheckAt: new Date() })
        .where(eq(agentSchedule.credentialId, credId));
      return {
        cursor: { uidValidity: '500', lastUid: 11 },
        messages: [incomingMessage({ uid: 11, messageId: '<mid-moved@example.com>' })],
        hasMore: false,
      };
    });

    expect(await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId))).toEqual([]);
    const [row] = await db.select().from(agentSchedule).where(eq(agentSchedule.id, scheduleId));
    expect(row).toMatchObject({ emailUidValidity: null, emailLastUid: null });
    expect(row!.emailNextCheckAt!.getTime()).toBeLessThanOrEqual(Date.now());
  });
});
