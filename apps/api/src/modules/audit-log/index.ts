import { Elysia } from 'elysia';
import { requireGod } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors } from '#shared/responses';
import { workspaceParams } from '#modules/workspaces/model';
import { AuditPageResponse, AuditSettingsBody, auditListQuery } from './model';
import { getAuditSettings, listAuditEvents, setAuditSettings } from './service';

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

// A workspace's owner and admins read its log; god reads every log and sets how long
// entries are kept.
export const auditLogRoutes = new Elysia({ name: 'audit-log', detail: { tags: ['Audit log'] } })
  .use(authContext)
  .use(guards)

  .get(
    '/workspaces/:workspaceId/audit-log',
    ({ standing, query }) => {
      assertEdition();
      return listAuditEvents({
        ...query,
        workspaceId: standing.workspaceId,
        limit: query.limit ?? 50,
      });
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      query: auditListQuery,
      response: { 200: AuditPageResponse, ...commonErrors },
      detail: {
        summary: 'List the audit log of a workspace',
        description:
          'Admin and security actions in the workspace, its teams and projects, and the sign-ins ' +
          'of its people, newest first.',
      },
    },
  )

  .get(
    '/god/audit-log',
    ({ user, query }) => {
      assertEdition();
      requireGod(user);
      return listAuditEvents({
        ...query,
        workspaceId: null,
        instance: query.all ?? false,
        limit: query.limit ?? 50,
      });
    },
    {
      query: auditListQuery,
      response: { 200: AuditPageResponse, ...commonErrors },
      detail: {
        summary: 'List the instance audit log',
        description:
          'God mode changes, user administration and failed sign-ins; with `all`, every ' +
          "workspace's events too.",
      },
    },
  )

  .get(
    '/god/audit-log-settings',
    ({ user }) => {
      assertEdition();
      requireGod(user);
      return getAuditSettings();
    },
    {
      response: { 200: AuditSettingsBody, ...accessErrors },
      detail: { summary: 'Get how long audit entries are kept' },
    },
  )

  .put(
    '/god/audit-log-settings',
    ({ user, body }) => {
      assertEdition();
      requireGod(user);
      return setAuditSettings(body);
    },
    {
      body: AuditSettingsBody,
      response: { 200: AuditSettingsBody, ...commonErrors },
      detail: {
        summary: 'Set how long audit entries are kept',
        description: 'Entries older than this many days are deleted by an hourly sweep.',
      },
    },
  );
