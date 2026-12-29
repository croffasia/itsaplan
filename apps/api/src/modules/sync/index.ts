import { isMcpRequest } from '#shared/mcp-request';
import { runnerQueueRevision } from '#modules/agents/queue/service';
import { projectGrants } from '#modules/workspaces/service';
import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { errors } from '#shared/responses';
import {
  approvalsRevision,
  inboxAllRevision,
  joinRequestsRevision,
  NO_REV,
  readRevs,
  scopeKindOf,
  type ScopeRead,
} from './service';
import { RevResponse, revQuery } from './model';

const MAX_SCOPES = 20;
// Scopes that belong to the session user rather than to an entity.
const PERSONAL_SCOPES = ['runnerQueue:1', 'inbox:all', 'joinRequests:1', 'approvals:1'];

// Live refresh: the change markers of everything one client is watching, in a
// single request. A screen registers the scopes it depends on, the client polls
// them together, and refetches its heavy queries only for the scopes that moved.
// The markers themselves are written by database triggers (migration 0070 and later ones);
// the api also moves runner-queue:<projectId> itself (agents/runner/run-events.ts and
// agents/core/runtime/trace-exporter.ts).
export const syncRoutes = new Elysia({ name: 'sync', detail: { tags: ['Sync'] } })
  .use(authContext)

  .get(
    '/sync/rev',
    async ({ user, query, request }) => {
      const userId = requireUser(user).id;
      const requested = query.scopes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (requested.length > MAX_SCOPES) {
        throw new HttpError(400, `At most ${MAX_SCOPES} scopes per request`);
      }

      // Keyed by what the client sent, so it can look the answer up without
      // knowing how a scope is stored.
      const reads = new Map<string, ScopeRead>();
      for (const scope of requested) {
        if (PERSONAL_SCOPES.includes(scope)) continue;
        const [kind, rawId] = scope.split(':');
        const spec = kind ? scopeKindOf(kind) : undefined;
        const id = Number(rawId);
        if (!spec || !Number.isInteger(id) || id <= 0) {
          throw new HttpError(400, `Unknown scope '${scope}'`);
        }
        reads.set(scope, { key: spec.key(id, userId), resource: spec.resource });
      }

      const grants = await projectGrants(userId);
      const [found, runnerQueue, inboxAll, joinRequests, approvals] = await Promise.all([
        readRevs([...reads.values()], userId, grants),
        requested.includes('runnerQueue:1')
          ? runnerQueueRevision(userId, grants, isMcpRequest(request.headers))
          : null,
        requested.includes('inbox:all') ? inboxAllRevision(userId, grants) : null,
        requested.includes('joinRequests:1') ? joinRequestsRevision(userId) : null,
        requested.includes('approvals:1') ? approvalsRevision(userId, grants) : null,
      ]);
      const revs = Object.fromEntries(
        [...reads].map(([scope, read]) => [scope, found[read.key] ?? NO_REV]),
      );
      if (runnerQueue !== null) revs['runnerQueue:1'] = runnerQueue;
      if (inboxAll !== null) revs['inbox:all'] = inboxAll;
      if (joinRequests !== null) revs['joinRequests:1'] = joinRequests;
      if (approvals !== null) revs['approvals:1'] = approvals;
      return { revs };
    },
    {
      query: revQuery,
      response: { 200: RevResponse, ...errors(400, 401) },
      detail: {
        summary: 'Get change markers',
        description:
          'Read the change marker of every scope a client is watching. A marker moves whenever anything that scope covers is written; its value is opaque — compare it with the previous one and refetch when it differs. An inaccessible scope reads as "0"; an unknown kind or a malformed id answers 400.',
      },
    },
  );
