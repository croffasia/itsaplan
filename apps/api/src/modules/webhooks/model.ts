import { t } from 'elysia';

export const webhookParams = t.Object({ webhookId: t.Numeric() });

export const createWebhookBody = t.Object({
  url: t.String({ minLength: 1 }),
  events: t.Array(t.String({ minLength: 1, maxLength: 100 }), {
    minItems: 1,
    description: 'Events from list_webhook_event_types.',
  }),
  isActive: t.Optional(t.Boolean()),
});

export const updateWebhookBody = t.Partial(createWebhookBody);

export const listDeliveriesQuery = t.Object({
  before: t.Optional(t.Numeric()),
  limit: t.Optional(t.Numeric()),
});

export const WebhookResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  url: t.String(),
  events: t.Array(t.String()),
  isActive: t.Boolean(),
  createdAt: t.String(),
});

export const WebhookSecretResponse = t.Object({ secret: t.String() });

export const WebhookWithSecretResponse = t.Composite([WebhookResponse, WebhookSecretResponse]);

export const WebhookDeliveryResponse = t.Object({
  id: t.Number(),
  eventId: t.String(),
  eventType: t.String(),
  status: t.String(),
  attempts: t.Number(),
  payload: t.Any(),
  responseStatus: t.Nullable(t.Number()),
  responseBody: t.Nullable(t.String()),
  lastError: t.Nullable(t.String()),
  nextAttemptAt: t.String(),
  createdAt: t.String(),
});

export const WebhookDeliveryPageResponse = t.Object({
  items: t.Array(WebhookDeliveryResponse),
  nextCursor: t.Nullable(t.Number()),
});

export const WebhookEventResponse = t.Object({
  event: t.String(),
  group: t.String({ description: 'The group the webhook dialog lists the event in.' }),
  example: t.Any({ description: 'An example of the body a webhook is sent for the event.' }),
});
