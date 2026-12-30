import { Elysia } from 'elysia';
import { HttpError } from '#shared/lib';
import { isProjectLocked } from '#shared/workspace-locks';
import { errors } from '#shared/responses';
import { getProjectById } from '#modules/projects/service';
import { handleGitEvent } from './handler';
import { detectProvider } from './providers';
import { WebhookAckResponse, webhookBody, webhookParams } from './model';
import {
  claimGitDelivery,
  findProjectByGitWebhookId,
  recordGitEvent,
  releaseGitDelivery,
} from './service';

// Inbound webhook receiver, shared by every supported repository host.
// Unauthenticated (a delivery carries no session) and mounted on the root app:
// the per-project secret, verified the way the sending provider supports, is the
// authentication. The body is parsed as text so a signature is computed over the
// exact bytes the provider signed.
async function receive({
  params,
  body,
  headers,
}: {
  params: { webhookId: string };
  body: string;
  headers: Record<string, string | undefined>;
}) {
  const found = await findProjectByGitWebhookId(params.webhookId);
  if (!found) throw new HttpError(404, 'Unknown webhook');
  const provider = detectProvider(headers);
  if (!provider) throw new HttpError(400, 'Unknown provider');
  if (!provider.verify(found.settings.secret, body, headers))
    throw new HttpError(401, 'Invalid signature');
  if (await isProjectLocked(found.projectId)) return { ok: true, handled: 'locked' };
  const project = await getProjectById(found.projectId);
  if (!project) throw new HttpError(404, 'Unknown webhook');
  // An archived project is read-only. It is acknowledged like a locked workspace, so the host
  // does not count the delivery as failed or retry it.
  if (project.archivedAt) return { ok: true, handled: 'archived' };

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Invalid JSON payload');
  }
  const origin = {
    key: provider.key(headers),
    label: provider.label(headers),
    sender: provider.sender(payload),
  };
  const repo = provider.repo(payload);
  if (repo) await recordGitEvent(found.projectId, repo, origin.label);

  const events = provider.parse(payload, headers);
  if (events.length === 0) return { ok: true, handled: 'ignored' };
  if (!found.settings.enabled) return { ok: true, handled: 'disabled' };
  // A provider sends a unique id per delivery and reuses it on redelivery; an id
  // seen before means a replay, which must not repeat its side effects.
  const deliveryId = provider.deliveryId(headers);
  if (deliveryId && !(await claimGitDelivery(found.projectId, deliveryId)))
    return { ok: true, handled: 'duplicate' };
  try {
    let handled = 'ignored';
    for (const event of events) {
      handled = await handleGitEvent(project, found.settings, origin, event);
    }
    return { ok: true, handled };
  } catch (err) {
    if (deliveryId) await releaseGitDelivery(found.projectId, deliveryId);
    throw err;
  }
}

const options = {
  parse: 'text' as const,
  body: webhookBody,
  params: webhookParams,
  response: { 200: WebhookAckResponse, ...errors(400, 401, 404) },
  detail: {
    summary: 'Receive a repository webhook',
    description:
      'Receive branch, pull request, and CI webhooks from supported repository providers, verify ' +
      'them against the project secret, and update linked issues.',
  },
};

export const gitWebhookRoutes = new Elysia({
  name: 'git-webhook',
  detail: { tags: ['Git'] },
})
  .post('/webhooks/git/:webhookId', receive, options)
  // The path GitHub repositories were connected to before the receiver took
  // other providers. Kept so those webhooks keep working.
  .post('/webhooks/github/:webhookId', receive, options);
