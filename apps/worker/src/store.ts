import { db, getJobSettings, webhook, webhookDelivery, type JobSettings } from '@repo/db';
import { eq, sql } from 'drizzle-orm';

export interface ClaimedDelivery {
  id: number;
  webhookId: number;
  eventId: string;
  eventType: string;
  payload: unknown;
  attempts: number;
  url: string;
  secret: string;
  isActive: boolean;
}

// Atomically claims up to batchSize due deliveries. FOR UPDATE SKIP LOCKED lets
// multiple worker replicas run without ever grabbing the same row. Claiming
// pushes next_attempt_at forward by the lease and bumps attempts, so a row whose
// worker crashes mid-delivery becomes claimable again after the lease — no
// separate recovery pass. The webhook's url/secret/is_active are read inline.
export async function claimDueDeliveries({
  batchSize,
  leaseSeconds,
}: JobSettings['webhooks']): Promise<ClaimedDelivery[]> {
  // MATERIALIZED picks the rows once. As `d.id IN (...)` the planner may rescan the pick
  // for every row it updates, and each rescan skips the rows already claimed and hands
  // out the next ones, past the batch.
  const rows = await db.execute(sql`
    WITH due AS MATERIALIZED (
      SELECT id FROM webhook_delivery
      WHERE status = 'pending' AND next_attempt_at <= now()
      ORDER BY next_attempt_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${batchSize}
    )
    UPDATE webhook_delivery d
    SET attempts = d.attempts + 1,
        next_attempt_at = now() + make_interval(secs => ${leaseSeconds})
    FROM due
    WHERE d.id = due.id
    RETURNING
      d.id,
      d.webhook_id AS "webhookId",
      d.event_id AS "eventId",
      d.event_type AS "eventType",
      d.payload,
      d.attempts,
      (SELECT url FROM webhook w WHERE w.id = d.webhook_id) AS url,
      (SELECT secret FROM webhook w WHERE w.id = d.webhook_id) AS secret,
      (SELECT is_active FROM webhook w WHERE w.id = d.webhook_id) AS "isActive"
  `);
  return rows as unknown as ClaimedDelivery[];
}

// The receiver's response recorded for the history view. Absent on a network or
// timeout error (no response arrived).
export interface DeliveryResponse {
  status?: number;
  body?: string;
}

export async function markSuccess(
  deliveryId: number,
  webhookId: number,
  response: DeliveryResponse,
): Promise<void> {
  await db
    .update(webhookDelivery)
    .set({
      status: 'success',
      lastError: null,
      responseStatus: response.status ?? null,
      responseBody: response.body ?? null,
    })
    .where(eq(webhookDelivery.id, deliveryId));
  await db.update(webhook).set({ consecutiveFailures: 0 }).where(eq(webhook.id, webhookId));
}

export async function scheduleRetry(
  deliveryId: number,
  webhookId: number,
  delayMs: number,
  error: string,
  response: DeliveryResponse,
): Promise<void> {
  const delaySeconds = Math.max(1, Math.ceil(delayMs / 1000));
  await db
    .update(webhookDelivery)
    .set({
      status: 'pending',
      nextAttemptAt: sql`now() + make_interval(secs => ${delaySeconds})`,
      lastError: error.slice(0, 500),
      responseStatus: response.status ?? null,
      responseBody: response.body ?? null,
    })
    .where(eq(webhookDelivery.id, deliveryId));
  await bumpWebhookFailure(webhookId);
}

export async function markFailed(
  deliveryId: number,
  webhookId: number,
  error: string,
  response: DeliveryResponse,
): Promise<void> {
  await db
    .update(webhookDelivery)
    .set({
      status: 'failed',
      lastError: error.slice(0, 500),
      responseStatus: response.status ?? null,
      responseBody: response.body ?? null,
    })
    .where(eq(webhookDelivery.id, deliveryId));
  await bumpWebhookFailure(webhookId);
}

// A delivery claimed for a webhook that is no longer active (auto-disabled or
// disabled by a user after the row was queued). Drop it without counting another
// failure against the already-disabled webhook.
export async function markSkippedInactive(deliveryId: number): Promise<void> {
  await db
    .update(webhookDelivery)
    .set({ status: 'failed', lastError: 'webhook disabled' })
    .where(eq(webhookDelivery.id, deliveryId));
}

// Increments the webhook's consecutive-failure counter and auto-disables it once
// the counter reaches the threshold, in one statement.
async function bumpWebhookFailure(webhookId: number): Promise<void> {
  const { disableThreshold } = (await getJobSettings()).webhooks;
  await db
    .update(webhook)
    .set({
      consecutiveFailures: sql`${webhook.consecutiveFailures} + 1`,
      isActive: sql`(${webhook.consecutiveFailures} + 1) < ${disableThreshold}`,
    })
    .where(eq(webhook.id, webhookId));
}

// Deletes succeeded deliveries older than the retention window. Best-effort; returns
// the number removed.
export async function cleanupOldDeliveries(retentionDays: number): Promise<number> {
  const res = await db.execute(sql`
    DELETE FROM webhook_delivery
    WHERE status = 'success' AND created_at < now() - make_interval(days => ${retentionDays})
  `);
  return (res as unknown as { count?: number }).count ?? 0;
}
