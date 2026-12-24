import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { idList } from '#shared/schemas';
import { errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import { isMcpRequest } from '#shared/mcp-request';
import {
  AffectedCountResponse,
  NotificationPageResponse,
  UnreadCountResponse,
  deleteNotificationsQuery,
  listNotificationsQuery,
  markAllReadBody,
  notificationParams,
  setNotificationReadBody,
  snoozeNotificationBody,
  unreadCountQuery,
} from './model';
import {
  listNotifications,
  unreadCount,
  setNotificationRead,
  markAllRead,
  snoozeNotification,
  deleteNotification,
  deleteNotifications,
  NOTIFICATION_TYPES,
  type NotificationType,
  type NotificationFilters,
  type DeleteScope,
} from './service';

// The query pattern admits only a list of positive ids.

// Inbox: the session user's own notifications across every project they are a
// member of. Every route is scoped to that user (no project permission needed to
// read your own inbox); single-notification actions only touch a row that belongs
// to the user.
export const notificationRoutes = new Elysia({
  name: 'notifications',
  detail: { tags: ['Notifications'] },
})
  .use(authContext)

  .get(
    '/notifications',
    async ({ user, query, request }) => {
      const userId = requireUser(user).id;
      const limit = query.limit != null ? Number(query.limit) : 30;
      let before = null;
      if (query.cursor) {
        try {
          before = JSON.parse(query.cursor);
        } catch {
          // Ignore a malformed cursor and serve the first page.
        }
      }
      const filters: NotificationFilters = {};
      if (query.types) {
        const types = query.types
          .split(',')
          .filter((x): x is NotificationType =>
            (NOTIFICATION_TYPES as readonly string[]).includes(x),
          );
        if (types.length) filters.types = types;
      }
      if (query.from) filters.fromUserId = query.from;
      if (query.projectId) filters.projectId = Number(query.projectId);
      filters.projectIds = idList(query.projectIds);
      filters.teamIds = idList(query.teamIds);
      filters.workspaceId = query.workspaceId;
      filters.includeRead = query.includeRead !== 'false';
      filters.includeSnoozed = query.includeSnoozed === 'true';
      filters.mcpOnly = isMcpRequest(request.headers);
      return listNotifications(userId, { before, limit, filters });
    },
    {
      query: listNotificationsQuery,
      response: { 200: NotificationPageResponse, ...errors(401) },
      detail: {
        summary: 'List inbox notifications',
        description: 'List your inbox notifications, newest first.',
        ...mcpTool('list_notifications'),
      },
    },
  )

  // The badge count. Refetched when the inbox scope of GET /sync/rev moves.
  .get(
    '/notifications/unread',
    async ({ user, query, request }) => {
      const userId = requireUser(user).id;
      const unread = await unreadCount(userId, {
        projectId: query.projectId ? Number(query.projectId) : undefined,
        projectIds: idList(query.projectIds),
        teamIds: idList(query.teamIds),
        workspaceId: query.workspaceId,
        mcpOnly: isMcpRequest(request.headers),
      });
      return { unread };
    },
    {
      query: unreadCountQuery,
      response: { 200: UnreadCountResponse, ...errors(401) },
      detail: {
        summary: 'Get unread notification count',
        description: 'Count your unread inbox notifications, in all projects, one or several.',
        ...mcpTool('get_unread_notification_count'),
      },
    },
  )

  .post(
    '/notifications/read-all',
    async ({ user, body, request }) => {
      const userId = requireUser(user).id;
      const count = await markAllRead(userId, body?.projectId, {
        projectIds: body?.projectIds,
        teamIds: body?.teamIds,
        workspaceId: body?.workspaceId,
        types: body?.types,
        fromUserId: body?.from,
        includeRead: body?.includeRead,
        includeSnoozed: body?.includeSnoozed ?? true,
        mcpOnly: isMcpRequest(request.headers),
      });
      return { count };
    },
    {
      body: markAllReadBody,
      response: { 200: AffectedCountResponse, ...errors(401) },
      detail: {
        summary: 'Mark all notifications read',
        description:
          'Mark your unread inbox notifications as read, in ' +
          'all projects or one. Returns the number changed.',
        ...mcpTool('mark_all_notifications_read', { additive: false }),
      },
    },
  )

  .delete(
    '/notifications',
    async ({ user, query }) => {
      const userId = requireUser(user).id;
      const scope = (query.scope ?? 'read') as DeleteScope;
      const projectId = query.projectId ? Number(query.projectId) : undefined;
      let types: NotificationType[] | undefined;
      if (query.types != null) {
        const supplied = query.types.split(',');
        if (supplied.some((value) => !(NOTIFICATION_TYPES as readonly string[]).includes(value)))
          throw new HttpError(400, 'Invalid notification type');
        types = supplied as NotificationType[];
      }
      const count = await deleteNotifications(userId, scope, projectId, {
        projectIds: idList(query.projectIds),
        teamIds: idList(query.teamIds),
        workspaceId: query.workspaceId,
        types,
        fromUserId: query.from,
        includeRead: query.includeRead !== 'false',
        includeSnoozed: query.includeSnoozed !== 'false',
      });
      return { count };
    },
    {
      query: deleteNotificationsQuery,
      response: { 200: AffectedCountResponse, ...errors(400, 401) },
      detail: {
        summary: 'Delete inbox notifications',
        description:
          'Delete the caller’s notifications by scope. completed includes read and unread ' +
          'notifications on completed or canceled issues; read-completed keeps only read ones. ' +
          'The type, actor and snooze filters narrow either scope.',
      },
    },
  )

  .post(
    '/notifications/:id/read',
    async ({ user, params, body, request }) => {
      const userId = requireUser(user).id;
      const read = body?.read ?? true;
      const ok = await setNotificationRead(userId, params.id, read, isMcpRequest(request.headers));
      if (!ok) throw new HttpError(404, 'Notification not found');
      return noContent();
    },
    {
      params: notificationParams,
      body: setNotificationReadBody,
      response: { 204: t.Void(), ...errors(401, 404) },
      detail: {
        summary: 'Mark a notification read or unread',
        description: 'Mark one of your inbox notifications as read, or as unread with read false.',
        ...mcpTool('mark_notification_read', { additive: false }),
      },
    },
  )

  .post(
    '/notifications/:id/snooze',
    async ({ user, params, body }) => {
      const userId = requireUser(user).id;
      const until = body.until ? new Date(body.until) : null;
      if (until && Number.isNaN(until.getTime())) throw new HttpError(400, 'Invalid snooze time');
      const ok = await snoozeNotification(userId, params.id, until);
      if (!ok) throw new HttpError(404, 'Notification not found');
      return noContent();
    },
    {
      params: notificationParams,
      body: snoozeNotificationBody,
      response: { 204: t.Void(), ...errors(400, 401, 404) },
      detail: {
        summary: 'Snooze a notification',
        description: 'Snooze a notification until a time, or clear its snooze.',
      },
    },
  )

  .delete(
    '/notifications/:id',
    async ({ user, params }) => {
      const userId = requireUser(user).id;
      const ok = await deleteNotification(userId, params.id);
      if (!ok) throw new HttpError(404, 'Notification not found');
      return noContent();
    },
    {
      params: notificationParams,
      response: { 204: t.Void(), ...errors(401, 404) },
      detail: { summary: 'Delete a notification' },
    },
  );
