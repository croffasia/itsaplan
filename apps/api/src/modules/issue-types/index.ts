import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import {
  IssueTypeIssueCountResponse,
  IssueTypeResponse,
  createIssueTypeBody,
  issueTypeParams,
  updateIssueTypeBody,
} from './model';
import { countIssueTypeIssues, createIssueType, updateIssueType, deleteIssueType } from './service';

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
        description: 'Create an issue type. isDefault makes it the default type for new issues.',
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
        description: "Update an issue type's name, color or default flag.",
        ...mcpTool('update_issue_type'),
      },
    },
  )

  .get(
    '/projects/:projectKey/issue-types/:typeId/issue-count',
    ({ params, project }) => countIssueTypeIssues(params.typeId, project.id),
    {
      params: issueTypeParams,
      permission: ['issue_types', 'delete'],
      response: { 200: IssueTypeIssueCountResponse, ...commonErrors },
      detail: {
        summary: 'Count the issues of an issue type',
        description:
          'The issues deleting the type leaves without a type: total includes the archived ' +
          'ones, which the board does not show.',
      },
    },
  )

  .delete(
    '/projects/:projectKey/issue-types/:typeId',
    async ({ params, project }) => {
      await deleteIssueType(params.typeId, project.id);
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
