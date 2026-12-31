import { randomUUID } from 'node:crypto';
import { aiAgent, db, user, webhook, webhookDelivery } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import type { ActivityActor } from '#modules/issues/activity';
import {
  CORE_WEBHOOK_EVENTS,
  webhookBody,
  type WebhookActor,
  type WebhookEventShape,
} from './events';
import { extensionWebhookEvent, type WebhookEventType } from './service';

async function resolveActor(actor: ActivityActor): Promise<WebhookActor> {
  if (!actor) return { type: 'system', id: null, name: null };
  if (typeof actor === 'object') return { type: 'system', id: null, name: actor.system };
  const [row] = await db
    .select({ name: user.name, agentId: aiAgent.id })
    .from(user)
    .leftJoin(aiAgent, eq(aiAgent.userId, user.id))
    .where(eq(user.id, actor))
    .limit(1);
  return { type: row?.agentId != null ? 'agent' : 'human', id: actor, name: row?.name ?? null };
}

export interface ProjectEvent {
  projectId: number;
  type: WebhookEventType;
  actor: ActivityActor;
  // The event's webhook payloads (`data`), one per issue, comment or run it covers. Built on
  // the first call and shared with the webhooks.
  load: () => Promise<unknown[]>;
}

type ProjectEventListener = (event: ProjectEvent) => Promise<void>;

const listeners: ProjectEventListener[] = [];

// Hands the events the webhooks get to an extension of the api, inside the request or
// the run that caused them. A listener that throws is logged and does not fail it.
// Returns the call that removes the listener.
export function onProjectEvent(listener: ProjectEventListener): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
}

// Whether a listener of onProjectEvent or a subscribed webhook takes eventType, for a
// caller that has to build the payloads before its write removes what they name.
export async function projectEventWanted(
  projectId: number,
  eventType: WebhookEventType,
): Promise<boolean> {
  return listeners.length > 0 || (await subscribedWebhooks(projectId, eventType)).length > 0;
}

// The active webhooks of the project that subscribe to eventType.
function subscribedWebhooks(projectId: number, eventType: string) {
  return db
    .select({ id: webhook.id })
    .from(webhook)
    .where(
      and(
        eq(webhook.projectId, projectId),
        eq(webhook.isActive, true),
        // events is a jsonb array of event-type strings. @> tests membership.
        sql`${webhook.events} @> ${JSON.stringify([eventType])}::jsonb`,
      ),
    );
}

// Fan-out for outgoing webhooks. Queues one delivery per active webhook of the
// project that subscribes to eventType, for each payload `load` returns. Each event
// gets its own eventId, shared by its deliveries and kept across retries so a
// receiver can deduplicate; the deliveries go in as one insert. Call it right after a
// domain mutation, next to the activity log. The payloads are built at most once, when a
// listener of onProjectEvent or a subscribed webhook needs them, so a project with no
// webhooks and no listener pays one indexed SELECT. The body is webhookBody's; the shared
// dedup id goes in the X-Itsaplan-Event-Id header, not in the body.
export async function emitWebhookEvents(
  projectId: number,
  eventType: WebhookEventType,
  load: () => Promise<unknown[]>,
  actor: ActivityActor,
): Promise<void> {
  let loaded: Promise<unknown[]> | undefined;
  const loadOnce = () => (loaded ??= load());
  await emitToListeners(projectId, eventType, loadOnce, actor);
  await deliver(projectId, eventType, CORE_WEBHOOK_EVENTS[eventType], loadOnce, actor);
}

// Gives the event to the listeners of onProjectEvent alone, for what no webhook may tell of.
export async function emitToListeners(
  projectId: number,
  type: WebhookEventType,
  load: () => Promise<unknown[]>,
  actor: ActivityActor,
): Promise<void> {
  for (const listener of listeners) {
    try {
      await listener({ projectId, type, actor, load });
    } catch (error) {
      console.error('[webhooks] event listener failed:', error);
    }
  }
}

// Sends an event an extension adds (setWebhookEvents) to the webhooks of the project that
// subscribe to it, as the core's events are sent. The listeners of onProjectEvent do not get
// it. An event no longer added sends nothing.
export async function emitExtensionWebhookEvent(
  projectId: number,
  event: string,
  load: () => Promise<unknown[]>,
  actor: ActivityActor,
): Promise<void> {
  const shape = extensionWebhookEvent(event);
  if (shape) await deliver(projectId, event, shape, load, actor);
}

async function deliver(
  projectId: number,
  eventType: string,
  shape: WebhookEventShape,
  load: () => Promise<unknown[]>,
  actor: ActivityActor,
): Promise<void> {
  const matching = await subscribedWebhooks(projectId, eventType);
  if (matching.length === 0) return;

  const payloads = await load();
  if (payloads.length === 0) return;

  const resolvedActor = await resolveActor(actor);
  const now = new Date();

  await db.insert(webhookDelivery).values(
    payloads.flatMap((data) => {
      const eventId = randomUUID();
      return matching.map((h) => ({
        webhookId: h.id,
        eventId,
        eventType,
        payload: webhookBody(shape, eventType, resolvedActor, data, now, h.id),
      }));
    }),
  );
}
