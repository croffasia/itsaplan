import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { paginate } from '#shared/pagination';
import { workspaceParams } from '#modules/workspaces/model';
import { createLibrarySkill, uploadSkillReference, saveSkillReference } from './library';
import { discoverGithubSkills } from './skill-format';
import {
  DiscoveredSkillListResponse,
  RefContentResponse,
  SkillListResponse,
  SkillPageResponse,
  skillListQuery,
  SkillMarkdownResponse,
  SkillResponse,
  createSkillBody,
  discoverSkillsBody,
  refPathQuery,
  workspaceSkillParams,
  updateReferenceBody,
  updateSkillBody,
  uploadReferenceBody,
} from './model';
import { withCopies } from './copies';
import {
  listSkills,
  listSkillOptions,
  getSkill,
  getSkillMarkdown,
  getSkillRefContent,
  updateSkill,
  deleteSkill,
  deleteReference,
} from './service';

// Workspace library writes can change instructions for agents on many teams.
// Keep these manager routes separate from team permissions and MCP tools.
export const workspaceSkillRoutes = new Elysia({
  name: 'workspace-skills',
  detail: { tags: ['Agent Skills'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/workspaces/:workspaceId/agent-skills',
    ({ standing: { workspaceId, userId }, query }) =>
      paginate(query, async (window) => {
        const filter = { search: query.search, sources: query.source?.split(',') };
        const page = await listSkills({ workspaceId }, window, filter);
        return withCopies(page, { workspaceId }, userId);
      }),
    {
      params: workspaceParams,
      query: skillListQuery,
      workspaceManager: true,
      response: { 200: SkillPageResponse, ...accessErrors },
      detail: { summary: 'List workspace skills' },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-skills/options',
    ({ standing }) => listSkillOptions({ workspaceId: standing.workspaceId }),
    {
      params: workspaceParams,
      workspaceManager: true,
      response: { 200: SkillListResponse, ...accessErrors },
      detail: { summary: 'List all workspace skills' },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-skills/:skillId',
    ({ params, standing }) => getSkill(params.skillId, { workspaceId: standing.workspaceId }),
    {
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 200: SkillResponse, ...accessErrors },
      detail: { summary: 'Get a workspace skill' },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-skills/:skillId/markdown',
    async ({ params, standing }) => {
      const markdown = await getSkillMarkdown(params.skillId, {
        workspaceId: standing.workspaceId,
      });
      return { markdown };
    },
    {
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 200: SkillMarkdownResponse, ...accessErrors },
      detail: { summary: 'Get workspace skill markdown' },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-skills/:skillId/references/content',
    async ({ params, standing, query }) => {
      const content = await getSkillRefContent(
        params.skillId,
        { workspaceId: standing.workspaceId },
        query.path,
      );
      return { content };
    },
    {
      params: workspaceSkillParams,
      query: refPathQuery,
      workspaceManager: true,
      response: { 200: RefContentResponse, ...accessErrors },
      detail: { summary: 'Get workspace skill reference file content' },
    },
  )

  .post(
    '/workspaces/:workspaceId/agent-skills/github/discover',
    ({ body }) => discoverGithubSkills(body.url),
    {
      params: workspaceParams,
      body: discoverSkillsBody,
      workspaceManager: true,
      response: { 200: DiscoveredSkillListResponse, ...commonErrors, ...errors(502) },
      detail: { summary: 'Discover GitHub skills for a workspace' },
    },
  )

  .post(
    '/workspaces/:workspaceId/agent-skills',
    async ({ standing, body, set }) => {
      set.status = 201;
      return createLibrarySkill({ workspaceId: standing.workspaceId }, body);
    },
    {
      params: workspaceParams,
      body: createSkillBody,
      workspaceManager: true,
      response: { 201: SkillResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: { summary: 'Create a workspace skill' },
    },
  )

  .patch(
    '/workspaces/:workspaceId/agent-skills/:skillId',
    ({ params, standing, body }) =>
      updateSkill(params.skillId, { workspaceId: standing.workspaceId }, body),
    {
      body: updateSkillBody,
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 200: SkillResponse, ...commonErrors, ...errors(409, 413) },
      detail: { summary: 'Update a workspace skill' },
    },
  )

  .delete(
    '/workspaces/:workspaceId/agent-skills/:skillId',
    async ({ params, standing }) => {
      const ok = await deleteSkill(params.skillId, { workspaceId: standing.workspaceId });
      if (!ok) throw new HttpError(404, 'Skill not found');
      return noContent();
    },
    {
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 204: t.Void(), ...accessErrors },
      detail: { summary: 'Delete a workspace skill' },
    },
  )

  .post(
    '/workspaces/:workspaceId/agent-skills/:skillId/references',
    ({ params, standing, body }) =>
      uploadSkillReference({ workspaceId: standing.workspaceId }, params.skillId, body.file),
    {
      body: uploadReferenceBody,
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 200: SkillResponse, ...commonErrors, ...errors(413) },
      detail: { summary: 'Add a workspace skill reference file' },
    },
  )

  .patch(
    '/workspaces/:workspaceId/agent-skills/:skillId/references/content',
    ({ params, standing, body }) =>
      saveSkillReference({ workspaceId: standing.workspaceId }, params.skillId, body),
    {
      body: updateReferenceBody,
      params: workspaceSkillParams,
      workspaceManager: true,
      response: { 200: SkillResponse, ...commonErrors, ...errors(413) },
      detail: { summary: 'Update workspace skill reference file content' },
    },
  )

  .delete(
    '/workspaces/:workspaceId/agent-skills/:skillId/references',
    async ({ params, standing, query }) => {
      return deleteReference(params.skillId, { workspaceId: standing.workspaceId }, query.path);
    },
    {
      params: workspaceSkillParams,
      query: refPathQuery,
      workspaceManager: true,
      response: { 200: SkillResponse, ...accessErrors },
      detail: { summary: 'Delete a workspace skill reference file' },
    },
  );
