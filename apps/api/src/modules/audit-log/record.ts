import { clientIp, getSessionFromHeaders } from '@repo/auth';
import type { SignInAttempt } from '@repo/auth/sign-in-observer';
import { editionOn } from '#shared/edition';
import type { RequestTracker } from '#shared/request-tracker';
import { auditRoute } from './events';
import { accountOf, recordAuditEvent, resolvePlace, workspacesOf } from './service';

// The fields a route keeps from its body, only where they are plain values.
function keptFields(body: unknown, keep: string[] | undefined): Record<string, unknown> {
  const details: Record<string, unknown> = {};
  if (!keep || typeof body !== 'object' || body === null) return details;
  for (const name of keep) {
    const value = (body as Record<string, unknown>)[name];
    if (value === undefined) continue;
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value))
      details[name] = value;
    else if (Array.isArray(value) && value.every((item) => typeof item === 'string'))
      details[name] = value;
  }
  return details;
}

// Which fields an update changed, by name only: their values may be secrets.
function changedFields(method: string, body: unknown): string[] | undefined {
  if (method !== 'PATCH' && method !== 'PUT') return undefined;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
  return Object.keys(body).sort();
}

// A target named by its path: the account, project or role the action is about.
function pathTarget(params: Record<string, unknown>): Record<string, unknown> {
  const ids: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(params)) {
    if (name === 'token') continue;
    if (name.endsWith('Id') && name !== 'workspaceId' && name !== 'teamId') ids[name] = value;
  }
  return ids;
}

// Records a listed request once it succeeded.
export const auditTracker: RequestTracker = async ({ request, route, params, body }) => {
  const entry = auditRoute(request.method, route);
  if (!entry || !editionOn()) return undefined;
  // Read now, before the handler: a delete takes the names with it. The session is not
  // resolved yet, so the project is looked up as the account the credentials name. Not
  // requestUser, which would count an API key's request a second time.
  const early = await getSessionFromHeaders(request.headers).catch(() => null);
  const place = await resolvePlace(entry.scope, params, early?.user.id ?? null);
  return async (answer) => {
    if (answer.status >= 300 || !answer.user) return;
    if (
      entry.scope === 'instance' &&
      typeof (body as { workspaceId?: unknown })?.workspaceId === 'number'
    )
      place.workspaceId = (body as { workspaceId: number }).workspaceId;
    if (
      entry.action === 'workspace.created' &&
      typeof (answer.value as { id?: unknown })?.id === 'number'
    )
      place.workspaceId = (answer.value as { id: number }).id;
    const changed = changedFields(request.method, body);
    await recordAuditEvent({
      ...place,
      action: entry.action,
      actor: { id: answer.user.id, name: answer.user.name, email: answer.user.email },
      details: {
        ...pathTarget(params),
        ...keptFields(body, entry.keep),
        ...(changed ? { changed } : {}),
      },
      ip: clientIp(request),
      userAgent: request.headers.get('user-agent'),
    });
  };
};

// A sign-in goes to the log of every workspace the account is in; a failure, which names
// only the address tried, to the instance's.
export async function recordSignIn(attempt: SignInAttempt): Promise<void> {
  if (!editionOn()) return;
  const ip = attempt.request ? clientIp(attempt.request) : null;
  const userAgent = attempt.request?.headers.get('user-agent') ?? null;
  if (!attempt.ok) {
    await recordAuditEvent({
      workspaceId: null,
      target: attempt.email,
      place: null,
      action: 'auth.sign_in_failed',
      actor: null,
      details: { method: attempt.method, reason: attempt.reason },
      ip,
      userAgent,
    });
    return;
  }
  const actor = await accountOf(attempt.userId);
  const workspaces = await workspacesOf(attempt.userId);
  for (const workspaceId of workspaces.length > 0 ? workspaces : [null]) {
    await recordAuditEvent({
      workspaceId,
      target: null,
      place: null,
      action: 'auth.signed_in',
      actor,
      details: { method: attempt.method },
      ip,
      userAgent,
    });
  }
}
