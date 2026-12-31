import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import {
  IssueTemplateListResponse,
  IssueTemplateResponse,
  createIssueTemplateBody,
  templateParams,
  updateIssueTemplateBody,
} from './model';
import {
  listIssueTemplates,
  createIssueTemplate,
  updateIssueTemplate,
  deleteIssueTemplate,
} from './service';

export const issueTemplateRoutes = new Elysia({
  name: 'issue-templates',
  detail: { tags: ['Issue Templates'] },
})
  .use(guards)
  .get(
    '/projects/:projectKey/issue-templates',
    async ({ project }) => {
      return listIssueTemplates(project.id);
    },
    {
      permission: ['issue_templates', 'read'],
      response: { 200: IssueTemplateListResponse, ...commonErrors },
      detail: {
        summary: "List a project's issue templates",
        description: "List a project's issue templates.",
        ...mcpTool('list_issue_templates'),
      },
    },
  )

  .post(
    '/projects/:projectKey/issue-templates',
    async ({ project, body, set }) => {
      try {
        set.status = 201;
        return await createIssueTemplate(project.id, body);
      } catch (err) {
        rethrowDuplicate(err, 'issue template');
      }
    },
    {
      body: createIssueTemplateBody,
      permission: ['issue_templates', 'create'],
      response: { 201: IssueTemplateResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create an issue template',
        description:
          'Create an issue template: the title, description ' +
          'and properties a new issue gets when created from it.',
        ...mcpTool('create_issue_template'),
      },
    },
  )

  .patch(
    '/projects/:projectKey/issue-templates/:templateId',
    async ({ project, params, body }) => {
      let template;
      try {
        template = await updateIssueTemplate(project.id, params.templateId, body);
      } catch (err) {
        rethrowDuplicate(err, 'issue template');
      }
      if (!template) throw new HttpError(404, 'Issue template not found');
      return template;
    },
    {
      body: updateIssueTemplateBody,
      params: templateParams,
      permission: ['issue_templates', 'edit'],
      response: { 200: IssueTemplateResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update an issue template',
        description:
          'Update an issue template. Omitted properties ' +
          'keep their value. `labelIds` replaces all labels.',
        ...mcpTool('update_issue_template'),
      },
    },
  )

  .delete(
    '/projects/:projectKey/issue-templates/:templateId',
    async ({ project, params }) => {
      const deleted = await deleteIssueTemplate(project.id, params.templateId);
      if (!deleted) throw new HttpError(404, 'Issue template not found');
      return noContent();
    },
    {
      params: templateParams,
      permission: ['issue_templates', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an issue template',
        description: 'Delete an issue template. Issues created from it do not change.',
        ...mcpTool('delete_issue_template'),
      },
    },
  );
