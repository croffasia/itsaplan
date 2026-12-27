import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { guards, entityGuard } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { assertPermission, checkPermission } from '#shared/access';
import { HttpError } from '#shared/lib';
import { assertPublicHttpUrl } from '#shared/net';
import { mcpTool } from '#mcp/generate';
import { accessErrors, commonErrors } from '#shared/responses';
import {
  WebhookDeliveryPageResponse,
  WebhookEventResponse,
  WebhookResponse,
  WebhookSecretResponse,
  WebhookWithSecretResponse,
  createWebhookBody,
  listDeliveriesQuery,
  updateWebhookBody,
  webhookParams,
} from './model';
import {
  listWebhooks,
  createWebhook,
  getWebhook,
  updateWebhook,
  readWebhookSecret,
  rotateWebhookSecret,
  deleteWebhook,
  listWebhookDeliveries,
  listWebhookEvents,
} from './service';

export const webhookRoutes = new Elysia({ name: 'webhooks', detail: { tags: ['Webhooks'] } })
  .use(authContext)
  .use(guards)
  .macro({
    webhook: entityGuard(
      'webhooks',
      'Webhook not found',
      async (p) => (await getWebhook(Number(p.webhookId)))?.projectId ?? null,
    ),
  })
  .get('/projects/:projectKey/webhooks', ({ project }) => listWebhooks(project.id), {
    permission: ['webhooks', 'read'],
    response: { 200: t.Array(WebhookResponse), ...accessErrors },
    detail: {
      summary: "List a project's webhooks",
      description:
        "List a project's webhooks, without their signing secrets. A secret is " +
        'returned when its webhook is created and when it is rotated.',
      ...mcpTool('list_webhooks'),
    },
  })

  .get('/projects/:projectKey/webhooks/event-types', () => listWebhookEvents(), {
    permission: ['webhooks', 'read'],
    response: { 200: t.Array(WebhookEventResponse), ...accessErrors },
    detail: {
      summary: 'List webhook events',
      description:
        'List the events a project webhook can subscribe to, each with its group and an ' +
        'example of the body it is sent: core events, then events the instance adds.',
      ...mcpTool('list_webhook_event_types'),
    },
  })

  .post(
    '/projects/:projectKey/webhooks',
    async ({ project, body, user, set }) => {
      await assertPermission(project.id, user, 'work_items', 'read');
      await assertPublicHttpUrl(body.url);
      set.status = 201;
      return createWebhook({
        projectId: project.id,
        url: body.url,
        events: body.events,
        isActive: body.isActive,
      });
    },
    {
      body: createWebhookBody,
      permission: ['webhooks', 'create'],
      response: { 201: WebhookWithSecretResponse, ...commonErrors },
      detail: {
        summary: 'Create a webhook',
        description:
          'Create a webhook. The response carries its signing secret, ' +
          'which the list does not repeat. Also needs work_items read.',
        ...mcpTool('create_webhook'),
      },
    },
  )

  .patch(
    '/webhooks/:webhookId',
    async ({ params, body, projectId, user }) => {
      await assertPermission(projectId, user, 'work_items', 'read');
      if (body.url !== undefined) await assertPublicHttpUrl(body.url);
      const updated = await updateWebhook(params.webhookId, body);
      if (!updated) throw new HttpError(404, 'Webhook not found');
      return updated;
    },
    {
      body: updateWebhookBody,
      params: webhookParams,
      webhook: 'edit',
      response: { 200: WebhookResponse, ...commonErrors },
      detail: {
        summary: 'Update a webhook',
        description:
          'Change the URL, the events or the state of a webhook. Also needs work_items read.',
        ...mcpTool('update_webhook'),
      },
    },
  )

  .get(
    '/webhooks/:webhookId/secret',
    async ({ params, user, set }) => {
      const found = await readWebhookSecret(params.webhookId);
      if (!found) throw new HttpError(404, 'Webhook not found');
      const maySign =
        (await checkPermission(found.projectId, user, 'webhooks', 'edit')) ||
        (await checkPermission(found.projectId, user, 'webhooks', 'create'));
      if (!maySign) throw new HttpError(403, 'Forbidden');
      set.headers['cache-control'] = 'private, no-store';
      return { secret: found.secret };
    },
    {
      params: webhookParams,
      webhook: 'read',
      response: { 200: WebhookSecretResponse, ...commonErrors },
      detail: {
        summary: 'Read the webhook secret',
        description:
          'Get the secret that signs the deliveries of one webhook. ' +
          'Only for a user who can create or edit webhooks.',
      },
    },
  )

  .post(
    '/webhooks/:webhookId/secret',
    async ({ params }) => {
      const rotated = await rotateWebhookSecret(params.webhookId);
      if (!rotated) throw new HttpError(404, 'Webhook not found');
      return rotated;
    },
    {
      params: webhookParams,
      webhook: 'edit',
      response: { 200: WebhookWithSecretResponse, ...commonErrors },
      detail: {
        summary: 'Rotate the webhook secret',
        description:
          'Issue a new signing secret. The next delivery is ' +
          'signed with it, so give it to the receiver first.',
        // The receiver rejects deliveries until it is given the new secret.
        ...mcpTool('rotate_webhook_secret', { destructiveHint: true }),
      },
    },
  )

  .delete(
    '/webhooks/:webhookId',
    async ({ params }) => {
      await deleteWebhook(params.webhookId);
      return noContent();
    },
    {
      params: webhookParams,
      webhook: 'delete',
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a webhook', ...mcpTool('delete_webhook') },
    },
  )

  .get(
    '/webhooks/:webhookId/deliveries',
    async ({ params, query, projectId, user }) => {
      await assertPermission(projectId, user, 'work_items', 'read');
      return listWebhookDeliveries(params.webhookId, { before: query.before, limit: query.limit });
    },
    {
      params: webhookParams,
      query: listDeliveriesQuery,
      webhook: 'read',
      response: { 200: WebhookDeliveryPageResponse, ...commonErrors },
      detail: {
        summary: 'List webhook deliveries',
        description: "List a webhook's delivery attempts. Also needs work_items read.",
        ...mcpTool('list_webhook_deliveries'),
      },
    },
  );
