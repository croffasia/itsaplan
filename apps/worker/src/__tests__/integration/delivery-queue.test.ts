import { afterEach, beforeEach, describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  INSTANCE_EMAIL_SECRET_KEY,
  JOB_SETTINGS_KEY,
  appSecret,
  db,
  defaultInstanceEmailConfig,
  defaultJobSettings,
  notificationDelivery,
  project,
  setSetting,
  team,
  webhook,
  webhookDelivery,
  workspace,
  writeSecret,
} from '@repo/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { processNotificationDeliveries } from '../../notification-delivery';
import {
  claimDueDeliveries,
  cleanupOldDeliveries,
  markFailed,
  markSkippedInactive,
  markSuccess,
  scheduleRetry,
} from '../../store';

// The queue around a send: which rows a pass claims, the lease that hides a claimed row from
// the next pass, what a retry, a failure and a success write, and which rows the cleanup
// removes. The rows the api writes in production are inserted directly; there is no api to
// call. Each test empties both queues first: a claim takes any due row in the database.

const secondsFromNow = (seconds: number) => new Date(Date.now() + seconds * 1000);

async function makeProject(): Promise<number> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Queue', slug: `queue-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [row] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Queue' })
    .returning({ id: team.id });
  const [created] = await db
    .insert(project)
    .values({ teamId: row!.id, key: randomUUID().slice(0, 8), name: 'Queue' })
    .returning({ id: project.id });
  return created!.id;
}

async function makeWebhook(projectId: number) {
  const [row] = await db
    .insert(webhook)
    .values({ projectId, url: 'https://hooks.example.test/in', secret: 'shh' })
    .returning();
  return row!;
}

async function queueWebhook(
  webhookId: number,
  values: Partial<typeof webhookDelivery.$inferInsert> = {},
) {
  const [row] = await db
    .insert(webhookDelivery)
    .values({
      webhookId,
      eventId: randomUUID(),
      eventType: 'issue.created',
      payload: { id: 1 },
      ...values,
    })
    .returning();
  return row!;
}

const readDelivery = async (id: number) =>
  (await db.select().from(webhookDelivery).where(eq(webhookDelivery.id, id)))[0];
const readWebhook = async (id: number) =>
  (await db.select().from(webhook).where(eq(webhook.id, id)))[0]!;

beforeEach(async () => {
  await db.delete(webhookDelivery);
  await db.delete(notificationDelivery);
});

afterEach(async () => {
  await setSetting(JOB_SETTINGS_KEY, defaultJobSettings());
});

describe('webhook delivery queue', () => {
  it('claims the oldest due pending rows up to the batch, and leases them', async () => {
    const hook = await makeWebhook(await makeProject());
    const oldest = await queueWebhook(hook.id, { nextAttemptAt: secondsFromNow(-30) });
    const older = await queueWebhook(hook.id, { nextAttemptAt: secondsFromNow(-20) });
    const due = await queueWebhook(hook.id, { nextAttemptAt: secondsFromNow(-10) });
    await queueWebhook(hook.id, { nextAttemptAt: secondsFromNow(600) });
    await queueWebhook(hook.id, { status: 'failed', nextAttemptAt: secondsFromNow(-40) });

    const first = await claimDueDeliveries({ ...defaultJobSettings().webhooks, batchSize: 2 });

    // RETURNING gives the claimed rows in no set order.
    expect(first.map((d) => d.id).sort((a, b) => a - b)).toEqual([oldest.id, older.id]);
    expect(first.find((d) => d.id === oldest.id)).toMatchObject({
      webhookId: hook.id,
      eventId: oldest.eventId,
      attempts: 1,
      url: hook.url,
      secret: hook.secret,
      isActive: true,
    });
    const leased = await readDelivery(oldest.id);
    expect(leased!.status).toBe('pending');
    expect(leased!.nextAttemptAt.getTime()).toBeGreaterThan(secondsFromNow(100).getTime());

    const second = await claimDueDeliveries({ ...defaultJobSettings().webhooks, batchSize: 2 });

    expect(second.map((d) => d.id)).toEqual([due.id]);
  });

  it('schedules a retry, counts the failure, and turns the webhook off at the threshold', async () => {
    const jobs = defaultJobSettings();
    await setSetting(JOB_SETTINGS_KEY, {
      ...jobs,
      webhooks: { ...jobs.webhooks, disableThreshold: 2 },
    });
    const hook = await makeWebhook(await makeProject());
    const retried = await queueWebhook(hook.id);
    const failed = await queueWebhook(hook.id);

    await scheduleRetry(retried.id, hook.id, 60_000, 'x'.repeat(600), {
      status: 503,
      body: 'busy',
    });

    const row = await readDelivery(retried.id);
    expect(row).toMatchObject({ status: 'pending', responseStatus: 503, responseBody: 'busy' });
    expect(row!.lastError).toHaveLength(500);
    expect(row!.nextAttemptAt.getTime()).toBeGreaterThan(secondsFromNow(50).getTime());
    expect(await readWebhook(hook.id)).toMatchObject({ consecutiveFailures: 1, isActive: true });

    await markFailed(failed.id, hook.id, 'HTTP 410', { status: 410 });

    expect(await readDelivery(failed.id)).toMatchObject({
      status: 'failed',
      lastError: 'HTTP 410',
      responseStatus: 410,
      responseBody: null,
    });
    expect(await readWebhook(hook.id)).toMatchObject({ consecutiveFailures: 2, isActive: false });
  });

  it('records a success and clears the failure count', async () => {
    const hook = await makeWebhook(await makeProject());
    const delivery = await queueWebhook(hook.id, { lastError: 'HTTP 503' });
    await db.update(webhook).set({ consecutiveFailures: 3 }).where(eq(webhook.id, hook.id));

    await markSuccess(delivery.id, hook.id, { status: 204, body: '' });

    expect(await readDelivery(delivery.id)).toMatchObject({
      status: 'success',
      lastError: null,
      responseStatus: 204,
    });
    expect((await readWebhook(hook.id)).consecutiveFailures).toBe(0);
  });

  it('drops a delivery of a turned-off webhook without counting a failure', async () => {
    const hook = await makeWebhook(await makeProject());
    await db
      .update(webhook)
      .set({ isActive: false, consecutiveFailures: 20 })
      .where(eq(webhook.id, hook.id));
    const delivery = await queueWebhook(hook.id);

    await markSkippedInactive(delivery.id);

    expect(await readDelivery(delivery.id)).toMatchObject({
      status: 'failed',
      lastError: 'webhook disabled',
    });
    expect((await readWebhook(hook.id)).consecutiveFailures).toBe(20);
  });

  it('removes only the successful deliveries older than the retention', async () => {
    const hook = await makeWebhook(await makeProject());
    const old = new Date(Date.now() - 31 * 86_400_000);
    const oldSuccess = await queueWebhook(hook.id, { status: 'success', createdAt: old });
    const kept = await Promise.all([
      queueWebhook(hook.id, { status: 'success' }),
      queueWebhook(hook.id, { status: 'failed', createdAt: old }),
      queueWebhook(hook.id, { status: 'pending', createdAt: old }),
    ]);

    expect(await cleanupOldDeliveries(30)).toBe(1);

    expect(await readDelivery(oldSuccess.id)).toBeUndefined();
    const left = await db
      .select({ id: webhookDelivery.id })
      .from(webhookDelivery)
      .where(
        inArray(
          webhookDelivery.id,
          kept.map((d) => d.id),
        ),
      );
    expect(left).toHaveLength(3);
  });
});

describe('notification delivery queue', () => {
  const realFetch = globalThis.fetch;

  // Resend answers by recipient: busy@ is a transient failure, bad@ a permanent one.
  beforeEach(async () => {
    await db.delete(appSecret);
    await writeSecret(
      INSTANCE_EMAIL_SECRET_KEY,
      {
        ...defaultInstanceEmailConfig(),
        resend: { enabled: true, apiKey: 're_test' },
        from: 'noreply@example.test',
      },
      {},
    );
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).startsWith('https://api.resend.com/')) return realFetch(input, init);
      const [to] = (JSON.parse(String(init?.body)) as { to: string[] }).to;
      if (to!.startsWith('busy@')) return new Response('try later', { status: 503 });
      if (to!.startsWith('bad@')) return new Response('invalid', { status: 422 });
      return Response.json({ id: 'sent' });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function queueEmail(
    projectId: number,
    recipient: string,
    values: Partial<typeof notificationDelivery.$inferInsert> = {},
  ) {
    const [row] = await db
      .insert(notificationDelivery)
      .values({
        projectId,
        channel: 'email',
        recipient,
        payload: { subject: 'Hello', text: 'Plain', emailSource: 'instance' },
        ...values,
      })
      .returning();
    return row!;
  }

  const readEmail = async (id: number) =>
    (await db.select().from(notificationDelivery).where(eq(notificationDelivery.id, id)))[0];
  const jobs = { ...defaultJobSettings().notifications, maxAttempts: 2 };

  it('deletes a sent row, retries a transient failure, and fails a permanent one', async () => {
    const projectId = await makeProject();
    const sent = await queueEmail(projectId, 'ok@example.test');
    const busy = await queueEmail(projectId, 'busy@example.test');
    const bad = await queueEmail(projectId, 'bad@example.test');
    const later = await queueEmail(projectId, 'ok@example.test', {
      nextAttemptAt: secondsFromNow(600),
    });

    await processNotificationDeliveries(jobs);

    expect(await readEmail(sent.id)).toBeUndefined();
    const retry = await readEmail(busy.id);
    expect(retry).toMatchObject({ status: 'pending', attempts: 1 });
    expect(retry!.lastError).toStartWith('Resend HTTP 503');
    expect(retry!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    const failed = await readEmail(bad.id);
    expect(failed).toMatchObject({ status: 'failed', attempts: 1 });
    expect(failed!.lastError).toStartWith('Resend HTTP 422');
    expect(await readEmail(later.id)).toMatchObject({ status: 'pending', attempts: 0 });
  });

  it('fails a transient failure once the attempts run out', async () => {
    const projectId = await makeProject();
    const busy = await queueEmail(projectId, 'busy@example.test', { attempts: 1 });

    await processNotificationDeliveries(jobs);

    expect(await readEmail(busy.id)).toMatchObject({ status: 'failed', attempts: 2 });
  });

  it('claims no more rows than the batch, and not a row waiting for its retry', async () => {
    const projectId = await makeProject();
    for (const to of [
      'busy@one.example.test',
      'busy@two.example.test',
      'busy@three.example.test',
    ]) {
      await queueEmail(projectId, to);
    }
    const attempts = async () =>
      (
        await db
          .select({ attempts: notificationDelivery.attempts })
          .from(notificationDelivery)
          .orderBy(sql`${notificationDelivery.id}`)
      ).map((r) => r.attempts);

    await processNotificationDeliveries({ ...jobs, batchSize: 2 });
    expect(await attempts()).toEqual([1, 1, 0]);

    await processNotificationDeliveries({ ...jobs, batchSize: 2 });
    expect(await attempts()).toEqual([1, 1, 1]);
  });
});
