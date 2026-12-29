import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import {
  CustomFieldListResponse,
  CustomFieldResponse,
  createCustomFieldBody,
  fieldParams,
  listFieldsQuery,
  updateCustomFieldBody,
} from './model';
import {
  listCustomFields,
  createCustomField,
  updateCustomField,
  deleteCustomField,
} from './service';

export const customFieldRoutes = new Elysia({
  name: 'custom-fields',
  detail: { tags: ['Custom Fields'] },
})
  .use(guards)
  // issueTypeId query param includes that type's own fields alongside the
  // project-wide ones; omitting it returns only the project-wide fields.
  .get(
    '/projects/:projectKey/custom-fields',
    async ({ project, query }) => {
      return listCustomFields(project.id, { issueTypeId: query.issueTypeId });
    },
    {
      query: listFieldsQuery,
      permission: ['custom_fields', 'read'],
      response: { 200: CustomFieldListResponse, ...commonErrors },
      detail: {
        summary: "List a project's custom fields",
        description: "List a project's custom fields.",
        ...mcpTool('list_custom_fields'),
      },
    },
  )

  .post(
    '/projects/:projectKey/custom-fields',
    async ({ project, body, set }) => {
      try {
        set.status = 201;
        return await createCustomField({ projectId: project.id, ...body });
      } catch (err) {
        rethrowDuplicate(err, 'field option');
      }
    },
    {
      body: createCustomFieldBody,
      permission: ['custom_fields', 'create'],
      response: { 201: CustomFieldResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create a custom field',
        description: 'Create a custom field in a project.',
        ...mcpTool('create_custom_field'),
      },
    },
  )

  .patch(
    '/projects/:projectKey/custom-fields/:fieldId',
    async ({ project, params, body }) => {
      let field;
      try {
        field = await updateCustomField(project.id, params.fieldId, body);
      } catch (err) {
        rethrowDuplicate(err, 'field option');
      }
      if (!field) throw new HttpError(404, 'Custom field not found');
      return field;
    },
    {
      body: updateCustomFieldBody,
      params: fieldParams,
      permission: ['custom_fields', 'edit'],
      response: { 200: CustomFieldResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update a custom field',
        description:
          'Update a custom field. Changing its type clears all its values on issues, except that ' +
          'a member field becoming multi_member keeps the person it holds. Narrowing ' +
          'the member scope clears the values it no longer allows. An option missing from ' +
          '`options` is deleted with all its selections. ' +
          'Pass the original field from list_custom_fields as `onlyIfUnchanged` to reject ' +
          'the update with 409 if the field or its options have changed.',
        ...mcpTool('update_custom_field', { destructiveHint: true }),
      },
    },
  )

  .delete(
    '/projects/:projectKey/custom-fields/:fieldId',
    async ({ project, params }) => {
      const deleted = await deleteCustomField(project.id, params.fieldId);
      if (!deleted) throw new HttpError(404, 'Custom field not found');
      return noContent();
    },
    {
      params: fieldParams,
      permission: ['custom_fields', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete a custom field',
        description: 'Delete a custom field.',
        ...mcpTool('delete_custom_field'),
      },
    },
  );
