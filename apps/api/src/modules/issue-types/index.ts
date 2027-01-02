import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import {
  IssueTypeResponse,
  createIssueTypeBody,
  issueTypeParams,
  updateIssueTypeBody,
} from './model';
import { createIssueType, updateIssueType, deleteIssueType } from './service';

export const issueTypeRoutes = new Elysia({
  name: 'issue-types',
  detail: { tags: ['Issue Types'] },
})
  .use(guards)
  .post(
    '/projects/:projectKey/issue-types',
    async ({ project, body, set }) => {
      try {
        set.status = 201;
        return await createIssueType({ projectId: project.id, ...body });
      } catch (err) {
        rethrowDuplicate(err, 'issue type');
      }
    },
    {
      body: createIssueTypeBody,
      permission: ['issue_types', 'create'],
      response: { 201: IssueTypeResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create an issue type',
        description:
          'Create an issue type. isDefault makes it the default type for new issues in place of the current default.',
        ...mcpTool('create_issue_type'),
      },
    },
  )

  .patch(
    '/projects/:projectKey/issue-types/:typeId',
    async ({ params, project, body }) => {
      let type;
      try {
        type = await updateIssueType(params.typeId, project.id, body);
      } catch (err) {
        rethrowDuplicate(err, 'issue type');
      }
      if (!type) throw new HttpError(404, 'Issue type not found');
      return type;
    },
    {
      body: updateIssueTypeBody,
      params: issueTypeParams,
      permission: ['issue_types', 'edit'],
      response: { 200: IssueTypeResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update an issue type',
        description:
          "Update an issue type's name, color or default flag. Setting isDefault clears it on the project's other types.",
        ...mcpTool('update_issue_type'),
      },
    },
  )

  .delete(
    '/projects/:projectKey/issue-types/:typeId',
    async ({ params, project }) => {
      const deleted = await deleteIssueType(params.typeId, project.id);
      if (!deleted) throw new HttpError(404, 'Issue type not found');
      return noContent();
    },
    {
      params: issueTypeParams,
      permission: ['issue_types', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an issue type',
        description: 'Delete an issue type.',
        ...mcpTool('delete_issue_type'),
      },
    },
  );
