import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db, project, team, webhook, webhookDelivery, workspace } from '@repo/db';
import { eq } from 'drizzle-orm';
import { cleanupOldDeliveries } from '../../store';

const DAY = 24 * 60 * 60 * 1000;

async function makeWebhook(): Promise<number> {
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
  const [row] = await db
    .insert(webhook)
    .values({ projectId: projectRow!.id, url: 'https://example.test/hook', secret: 'secret' })
    .returning({ id: webhook.id });
  return row!.id;
}

async function makeDelivery(webhookId: number, status: string, ageDays: number) {
  const [row] = await db
    .insert(webhookDelivery)
    .values({
      webhookId,
      eventId: randomUUID(),
      eventType: 'issue.created',
      payload: { title: 'Deleted later' },
      status,
      responseBody: 'receiver answer',
      createdAt: new Date(Date.now() - ageDays * DAY),
    })
    .returning({ id: webhookDelivery.id });
  return row!.id;
}

async function statusesLeft(webhookId: number): Promise<string[]> {
  const rows = await db
    .select({ status: webhookDelivery.status })
    .from(webhookDelivery)
    .where(eq(webhookDelivery.webhookId, webhookId));
  return rows.map((row) => row.status).sort();
}

describe('cleanupOldDeliveries', () => {
  it('deletes successful and failed deliveries past the retention, and keeps pending ones', async () => {
    const webhookId = await makeWebhook();
    await makeDelivery(webhookId, 'success', 40);
    await makeDelivery(webhookId, 'failed', 40);
    await makeDelivery(webhookId, 'pending', 40);
    await makeDelivery(webhookId, 'success', 1);
    await makeDelivery(webhookId, 'failed', 1);

    await cleanupOldDeliveries(30);

    expect(await statusesLeft(webhookId)).toEqual(['failed', 'pending', 'success']);
  });
});
