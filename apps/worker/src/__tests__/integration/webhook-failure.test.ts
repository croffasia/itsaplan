import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db, getJobSettings, project, team, webhook, webhookDelivery, workspace } from '@repo/db';
import { eq } from 'drizzle-orm';
import { markFailed, scheduleRetry } from '../../store';

// The rows the api writes in production are inserted directly: there is no api to call.

async function makeWebhook(values: {
  isActive: boolean;
  consecutiveFailures: number;
}): Promise<{ webhookId: number; deliveryId: number }> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Hooks', slug: `hooks-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Hooks' })
    .returning({ id: team.id });
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Hooks' })
    .returning({ id: project.id });
  const [hook] = await db
    .insert(webhook)
    .values({
      projectId: projectRow!.id,
      url: 'https://receiver.example.com/hook',
      secret: 'secret',
      events: ['issue.created'],
      ...values,
    })
    .returning({ id: webhook.id });
  const [delivery] = await db
    .insert(webhookDelivery)
    .values({
      webhookId: hook!.id,
      eventId: randomUUID(),
      eventType: 'issue.created',
      payload: {},
    })
    .returning({ id: webhookDelivery.id });
  return { webhookId: hook!.id, deliveryId: delivery!.id };
}

async function readWebhook(webhookId: number) {
  const [row] = await db
    .select({ isActive: webhook.isActive, consecutiveFailures: webhook.consecutiveFailures })
    .from(webhook)
    .where(eq(webhook.id, webhookId));
  return row!;
}

describe('webhook failure counter', () => {
  it('keeps a webhook disabled during the delivery off after the delivery fails', async () => {
    const { webhookId, deliveryId } = await makeWebhook({
      isActive: false,
      consecutiveFailures: 0,
    });

    await markFailed(deliveryId, webhookId, 'HTTP 500', { status: 500 });

    expect(await readWebhook(webhookId)).toEqual({ isActive: false, consecutiveFailures: 1 });
  });

  it('keeps a webhook disabled during the delivery off after a retry is scheduled', async () => {
    const { webhookId, deliveryId } = await makeWebhook({
      isActive: false,
      consecutiveFailures: 0,
    });

    await scheduleRetry(deliveryId, webhookId, 1000, 'HTTP 500', { status: 500 });

    expect(await readWebhook(webhookId)).toEqual({ isActive: false, consecutiveFailures: 1 });
  });

  it('keeps an active webhook on below the threshold and turns it off at the threshold', async () => {
    const { disableThreshold } = (await getJobSettings()).webhooks;
    const below = await makeWebhook({ isActive: true, consecutiveFailures: 0 });
    const atLimit = await makeWebhook({
      isActive: true,
      consecutiveFailures: disableThreshold - 1,
    });

    await markFailed(below.deliveryId, below.webhookId, 'HTTP 500', { status: 500 });
    await markFailed(atLimit.deliveryId, atLimit.webhookId, 'HTTP 500', { status: 500 });

    expect((await readWebhook(below.webhookId)).isActive).toBe(disableThreshold > 1);
    expect(await readWebhook(atLimit.webhookId)).toEqual({
      isActive: false,
      consecutiveFailures: disableThreshold,
    });
  });
});
