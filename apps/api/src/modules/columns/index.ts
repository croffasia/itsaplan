import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { assertPermission, requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import {
  ColumnIssueCountResponse,
  ColumnListResponse,
  ColumnResponse,
  columnParams,
  createColumnBody,
  deleteColumnBody,
  reorderColumnsBody,
  updateColumnBody,
} from './model';
import {
  listColumns,
  createColumn,
  updateColumn,
  reorderColumns,
  deleteColumn,
  countColumnIssues,
} from './service';

export const columnRoutes = new Elysia({ name: 'columns', detail: { tags: ['Columns'] } })
  .use(authContext)
  .use(guards)
  .post(
    '/projects/:projectKey/columns',
    async ({ project, body, set }) => {
      set.status = 201;
      return createColumn({ projectId: project.id, ...body });
    },
    {
      body: createColumnBody,
      permission: ['states', 'create'],
      response: { 201: ColumnResponse, ...commonErrors },
      detail: {
        summary: 'Create a column',
        description: 'Create a column (workflow state).',
        ...mcpTool('create_column'),
      },
    },
  )

  .put(
    '/projects/:projectKey/columns/reorder',
    async ({ project, body }) => {
      await reorderColumns(project.id, body.orderedIds);
      return listColumns(project.id);
    },
    {
      body: reorderColumnsBody,
      permission: ['states', 'edit'],
      response: { 200: ColumnListResponse, ...commonErrors },
      detail: {
        summary: 'Reorder columns',
        description: "Reorder a project's columns. orderedIds lists all column ids, left to right.",
        ...mcpTool('reorder_columns'),
      },
    },
  )

  .patch(
    '/projects/:projectKey/columns/:columnId',
    async ({ params, project, body }) => {
      const column = await updateColumn(params.columnId, project.id, body);
      if (!column) throw new HttpError(404, 'Column not found');
      return column;
    },
    {
      body: updateColumnBody,
      params: columnParams,
      permission: ['states', 'edit'],
      response: { 200: ColumnResponse, ...commonErrors },
      detail: {
        summary: 'Update a column',
        description: "Update a column's name, state type, color, WIP limit or auto-assignee.",
        ...mcpTool('update_column'),
      },
    },
  )

  .get(
    '/projects/:projectKey/columns/:columnId/issue-count',
    async ({ params, project, user }) => {
      await assertPermission(project.id, user, 'work_items', 'read');
      return countColumnIssues(params.columnId, project.id);
    },
    {
      params: columnParams,
      permission: ['states', 'delete'],
      response: { 200: ColumnIssueCountResponse, ...commonErrors },
      detail: {
        summary: 'Count the issues of a column',
        description:
          "The issues deleting the column with mode 'delete' removes: total includes the " +
          'archived ones, which the board does not show. Also needs work_items read.',
      },
    },
  )

  .delete(
    '/projects/:projectKey/columns/:columnId',
    async ({ params, project, body, user }) => {
      const { total } = await countColumnIssues(params.columnId, project.id);
      if (total > 0) {
        const action = body.mode === 'move' ? 'edit' : 'delete';
        await assertPermission(project.id, user, 'work_items', action);
      }
      await deleteColumn(params.columnId, project.id, body, requireUser(user).id);
      return noContent();
    },
    {
      body: deleteColumnBody,
      params: columnParams,
      permission: ['states', 'delete'],
      response: { 204: t.Void(), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Delete a column',
        description:
          "Delete a column. mode 'move' moves its issues to targetColumnId. mode 'delete' " +
          'deletes them, archived ones included; pass issueCount from the issue-count route ' +
          'to refuse the delete when the column holds other issues by then. You cannot ' +
          'delete the last backlog column, or a column whose agent ' +
          "schedules have unfinished runs. The column's schedules are deleted with it. A " +
          "column that holds issues also needs work_items edit for mode 'move', or " +
          "work_items delete for mode 'delete'.",
        ...mcpTool('delete_column'),
      },
    },
  );
