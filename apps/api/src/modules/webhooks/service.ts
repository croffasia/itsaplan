import { randomBytes } from 'node:crypto';
import { db, webhook, webhookDelivery } from '@repo/db';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { HttpError, iso } from '#shared/lib';
import { CORE_WEBHOOK_EVENTS, EXAMPLE_ACTOR, EXAMPLE_AT, webhookBody } from './events';

// Outgoing webhook subscriptions on a project. A subscription targets a `url` and
// lists the event types it wants. It carries its own `secret`, which signs the
// payloads sent to that url. This layer only stores and returns the subscription.
// The delivery side is separate.

// The core's event types a subscription can select. Keep this list in sync with the events
// emitted through modules/issues/webhook-payload.ts, modules/documents/webhook-payload.ts and
// modules/agents/core/run-finished.ts.
// An extension of the api adds its own with setWebhookEvents.
//
// issue.updated fires on any field change, archiving and restoring included. The
// granular issue.assigned, issue.state_changed, and issue.label_changed fire in
// addition, and only when that specific field changes on an existing issue. issue.state_changed fires when the
// issue moves to a different state (column). issue.link_changed fires for both issues
// of an added or removed relation, and without issue.updated: no field of either
// issue changed.
export const WEBHOOK_EVENT_TYPES = [
  'issue.created',
  'issue.updated',
  'issue.deleted',
  'issue.assigned',
  'issue.state_changed',
  'issue.label_changed',
  'issue.link_changed',
  'comment.created',
  // An edit changes a comment's body; a delete removes the comment and its replies.
  // Both carry the comment as their payload, and neither fires comment.created
  // again for the replies a delete takes with it.
  'comment.updated',
  'comment.deleted',
  // A comment on a public page of the project's Docs: created; edited, or its thread resolved
  // or reopened; deleted. A delete takes the replies with it and sends no event for them. A
  // private page sends none (modules/documents/webhook-payload.ts).
  'document_comment.created',
  'document_comment.updated',
  'document_comment.deleted',
  // A run of an agent in the project ended: success, failed or canceled. Its payload is
  // the run (modules/agents/core/run-finished.ts).
  'agent_run.finished',
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

// `group` is the card of the webhook dialog the event is listed in: a core event's group or a
// new one, named in the web texts. `example` is the envelope's `data`. An extension of the api
// adds its own events with setWebhookEvents and sends them with emitExtensionWebhookEvent.
export interface WebhookEventDefinition {
  event: string;
  group: string;
  action: 'create' | 'update' | 'remove';
  type: string;
  example: Record<string, unknown>;
}

let extensionEvents: WebhookEventDefinition[] = [];

// Replaces the events an extension adds; none takes them away. A webhook keeps an event taken
// away, and is sent none of it. A name the core or another event has throws.
export function setWebhookEvents(next: WebhookEventDefinition[] = []): void {
  const taken = new Set<string>(WEBHOOK_EVENT_TYPES);
  for (const one of next) {
    if (taken.has(one.event)) throw new Error(`Webhook event '${one.event}' is taken`);
    taken.add(one.event);
  }
  extensionEvents = next;
}

export function extensionWebhookEvent(event: string): WebhookEventDefinition | undefined {
  return extensionEvents.find((one) => one.event === event);
}

// Every event a webhook may subscribe to: the core's, then the ones an extension adds.
function webhookEventDefinitions(): WebhookEventDefinition[] {
  return [
    ...WEBHOOK_EVENT_TYPES.map((event) => ({ event, ...CORE_WEBHOOK_EVENTS[event] })),
    ...extensionEvents,
  ];
}

// The events with their group and an example of the body a webhook is sent.
export function listWebhookEvents() {
  return webhookEventDefinitions().map((one) => ({
    event: one.event,
    group: one.group,
    example: webhookBody(one, one.event, EXAMPLE_ACTOR, one.example, EXAMPLE_AT, 1),
  }));
}

// An event no one offers is refused, unless the webhook has it already: one an extension took
// away stays on the webhooks that subscribe to it.
function checkEvents(events: string[], kept: string[] = []): void {
  const known = new Set([...webhookEventDefinitions().map((one) => one.event), ...kept]);
  const unknown = events.find((event) => !known.has(event));
  if (unknown) throw new HttpError(400, `Unknown webhook event: ${unknown}`);
}

export interface WebhookRow {
  id: number;
  projectId: number;
  url: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
}

export interface WebhookRowWithSecret extends WebhookRow {
  secret: string;
}

function mapWebhook(row: typeof webhook.$inferSelect): WebhookRow {
  return {
    id: row.id,
    projectId: row.projectId,
    url: row.url,
    events: (row.events as string[]) ?? [],
    isActive: row.isActive,
    createdAt: iso(row.createdAt),
  };
}

function mapWebhookWithSecret(row: typeof webhook.$inferSelect): WebhookRowWithSecret {
  return { ...mapWebhook(row), secret: row.secret };
}

// A signing secret for a new subscription. The server generates it, and never derives
// it from user input.
export function generateSecret(): string {
  return `whsec_${randomBytes(24).toString('hex')}`;
}

export async function listWebhooks(projectId: number): Promise<WebhookRow[]> {
  const rows = await db
    .select()
    .from(webhook)
    .where(eq(webhook.projectId, projectId))
    .orderBy(webhook.id);
  return rows.map(mapWebhook);
}

export async function createWebhook(input: {
  projectId: number;
  url: string;
  events: string[];
  isActive?: boolean;
}): Promise<WebhookRowWithSecret> {
  checkEvents(input.events);
  const [row] = await db
    .insert(webhook)
    .values({
      projectId: input.projectId,
      url: input.url,
      secret: generateSecret(),
      events: input.events,
      isActive: input.isActive ?? true,
    })
    .returning();
  return mapWebhookWithSecret(row);
}

export async function getWebhook(id: number): Promise<WebhookRow | null> {
  const rows = await db.select().from(webhook).where(eq(webhook.id, id));
  return rows[0] ? mapWebhook(rows[0]) : null;
}

export async function readWebhookSecret(
  id: number,
): Promise<{ projectId: number; secret: string } | null> {
  const rows = await db
    .select({ projectId: webhook.projectId, secret: webhook.secret })
    .from(webhook)
    .where(eq(webhook.id, id));
  return rows[0] ?? null;
}

// Updates only the fields the patch provides. The secret changes only through rotation.
export async function updateWebhook(
  id: number,
  patch: { url?: string; events?: string[]; isActive?: boolean },
): Promise<WebhookRow | null> {
  const set: PgUpdateSetSource<typeof webhook> = {};
  if (patch.url !== undefined) set.url = patch.url;
  if (patch.events !== undefined) {
    checkEvents(patch.events, (await getWebhook(id))?.events);
    set.events = patch.events;
  }
  if (patch.isActive !== undefined) set.isActive = patch.isActive;
  // The worker keeps a webhook active while its consecutive failures stay under the
  // disable threshold, and clears that counter only on a delivery that succeeds. A
  // webhook switched back on therefore starts at the threshold, and its next failed
  // attempt disables it again, so turning it on clears the counter with it. Switching an
  // active webhook off clears it too: the webhook stats read failures on an inactive
  // webhook as one the worker disabled, and an edit that leaves it off keeps that count.
  if (patch.isActive === true) set.consecutiveFailures = 0;
  if (patch.isActive === false)
    set.consecutiveFailures = sql`CASE WHEN ${webhook.isActive} THEN 0 ELSE ${webhook.consecutiveFailures} END`;
  if (Object.keys(set).length === 0) return getWebhook(id);
  const [row] = await db.update(webhook).set(set).where(eq(webhook.id, id)).returning();
  return row ? mapWebhook(row) : null;
}

// Deliveries are signed when they are sent, so a retry queued before the rotation is
// signed with the new secret too.
export async function rotateWebhookSecret(id: number): Promise<WebhookRowWithSecret | null> {
  const [row] = await db
    .update(webhook)
    .set({ secret: generateSecret() })
    .where(eq(webhook.id, id))
    .returning();
  return row ? mapWebhookWithSecret(row) : null;
}

export async function deleteWebhook(id: number): Promise<void> {
  await db.delete(webhook).where(eq(webhook.id, id));
}

// --- Delivery history ------------------------------------------------------------

export interface WebhookDeliveryRow {
  id: number;
  eventId: string;
  eventType: string;
  status: string;
  attempts: number;
  // The payload we sent (the request body), for the "sent" view.
  payload: unknown;
  responseStatus: number | null;
  responseBody: string | null;
  lastError: string | null;
  nextAttemptAt: string;
  createdAt: string;
}

export interface WebhookDeliveryPage {
  items: WebhookDeliveryRow[];
  // The id to pass as `before` to load the next page, or null on the last page.
  nextCursor: number | null;
}

function mapDelivery(row: typeof webhookDelivery.$inferSelect): WebhookDeliveryRow {
  return {
    id: row.id,
    eventId: row.eventId,
    eventType: row.eventType,
    status: row.status,
    attempts: row.attempts,
    payload: row.payload,
    responseStatus: row.responseStatus,
    responseBody: row.responseBody,
    lastError: row.lastError,
    nextAttemptAt: iso(row.nextAttemptAt),
    createdAt: iso(row.createdAt),
  };
}

// One page of the webhook's deliveries, newest first. Keyset pagination by id, which
// works because delivery ids only grow: pass the previous page's nextCursor as
// `before` to get the next page. This clamps limit to 1..50.
export async function listWebhookDeliveries(
  webhookId: number,
  opts: { before?: number; limit?: number } = {},
): Promise<WebhookDeliveryPage> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 50);
  const rows = await db
    .select()
    .from(webhookDelivery)
    .where(
      and(
        eq(webhookDelivery.webhookId, webhookId),
        opts.before ? lt(webhookDelivery.id, opts.before) : undefined,
      ),
    )
    .orderBy(desc(webhookDelivery.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    items: page.map(mapDelivery),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  };
}
