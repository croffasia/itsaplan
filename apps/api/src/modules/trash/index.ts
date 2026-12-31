import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { paginate } from '#shared/pagination';
import { commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import {
  trashItemParams,
  trashListQuery,
  TrashPageResponse,
  trashProjectParams,
  TrashRestoreResponse,
} from './model';
import { listTrash, purgeTrashItem, restoreTrashItem } from './service';

export const trashRoutes = new Elysia({ name: 'trash', detail: { tags: ['Trash'] } })
  .use(authContext)
  .use(guards)
  .get(
    '/projects/:projectKey/trash',
    async ({ project, query, user }) => {
      const current = requireUser(user);
      return paginate(query, (window) =>
        listTrash(project, current.id, { kind: query.kind, ...window }),
      );
    },
    {
      params: trashProjectParams,
      query: trashListQuery,
      permission: ['work_items', 'read'],
      response: { 200: TrashPageResponse, ...commonErrors },
      detail: {
        summary: 'List deleted items in the project trash',
        description:
          'List deleted issues, comments and attachments in a project, newest deleted first. ' +
          'Filter by `kind` (issue, comment, attachment).',
        ...mcpTool('list_trash'),
      },
    },
  )
  .post(
    '/projects/:projectKey/trash/:kind/:id/restore',
    async ({ project, params, user }) =>
      restoreTrashItem(project, params.kind, params.id, requireUser(user).id),
    {
      params: trashItemParams,
      permission: ['work_items', 'read'],
      response: { 200: TrashRestoreResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Restore a deleted item from the project trash',
        description:
          'Restore a deleted issue, comment or attachment together with child records deleted ' +
          'with it. Available to project owners and to the person who deleted the item, who needs ' +
          'work_items edit for an issue, comments create (internal_comments create for an ' +
          'internal one) for a comment and attachments delete for an attachment. Returns 409 if the parent issue or comment is still deleted.',
        ...mcpTool('restore_trash_item', { additive: false }),
      },
    },
  )
  .delete(
    '/projects/:projectKey/trash/:kind/:id',
    async ({ project, params }) => {
      await purgeTrashItem(project, params.kind, params.id);
      return noContent();
    },
    {
      params: trashItemParams,
      projectOwner: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Permanently delete an item from the project trash',
        description:
          'Delete an issue, comment or attachment from the project trash for good, including ' +
          'its stored files. Limited to project owners.',
        ...mcpTool('purge_trash_item', { destructiveHint: true }),
      },
    },
  );
