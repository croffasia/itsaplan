import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import { paginate } from '#shared/pagination';
import { teamParams } from '#modules/teams/model';
import { createLibrarySkill, uploadSkillReference, saveSkillReference } from './library';
import { discoverGithubSkills } from './skill-format';
import {
  DiscoveredSkillListResponse,
  RefContentResponse,
  SkillListResponse,
  SkillPageResponse,
  teamSkillListQuery,
  SkillMarkdownResponse,
  SkillResponse,
  agentParams,
  createSkillBody,
  discoverSkillsBody,
  refPathQuery,
  setAgentSkillsBody,
  skillParams,
  updateReferenceBody,
  updateSkillBody,
  uploadReferenceBody,
} from './model';
import { withCopies } from './copies';
import {
  listSkills,
  listSharedSkills,
  listSkillOptions,
  getSkill,
  getSkillMarkdown,
  getSkillRefContent,
  updateSkill,
  deleteSkill,
  deleteReference,
  listAgentSkills,
  setAgentSkills,
} from './service';
import { agentInTeam, agentScopeOf, assertFullAgentAccess } from '../core/service';

// The team's library stays private. The picker, individual reads and the list's workspace
// scope also give shared skills of its workspace. Only workspace managers may change those.
export const agentSkillRoutes = new Elysia({
  name: 'agent-skills',
  detail: { tags: ['Agent Skills'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/teams/:teamId/agent-skills',
    ({ membership: { teamId, userId }, query }) =>
      paginate(query, async (window) => {
        const filter = { search: query.search, sources: query.source?.split(',') };
        const page =
          query.scope === 'workspace'
            ? await listSharedSkills(teamId, window, filter)
            : await listSkills({ teamId }, window, filter);
        return withCopies(page, { teamId }, userId);
      }),
    {
      params: teamParams,
      query: teamSkillListQuery,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: SkillPageResponse, ...accessErrors },
      detail: {
        summary: 'List agent skills',
        description:
          "List the team's skill library, or the skills its workspace shares, one page at a time, " +
          "with each skill's reference files. For both at once, use list_agent_skill_options.",
        ...mcpTool('list_agent_skills'),
      },
    },
  )

  .get(
    '/teams/:teamId/agent-skills/options',
    ({ membership }) => listSkillOptions({ teamId: membership.teamId }),
    {
      params: teamParams,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: SkillListResponse, ...accessErrors },
      detail: {
        summary: 'List every agent skill',
        description: 'List team and shared workspace skills available to this team.',
        ...mcpTool('list_agent_skill_options'),
      },
    },
  )

  .get(
    '/teams/:teamId/agent-skills/:skillId',
    ({ params, membership }) => getSkill(params.skillId, { teamId: membership.teamId }),
    {
      params: skillParams,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: SkillResponse, ...accessErrors },
      detail: {
        summary: 'Get an agent skill',
        description:
          "Get a skill's metadata and reference files. For " +
          'the SKILL.md text, use get_agent_skill_markdown.',
        ...mcpTool('get_agent_skill'),
      },
    },
  )

  // The full SKILL.md content, for the editor and to display the skill.
  .get(
    '/teams/:teamId/agent-skills/:skillId/markdown',
    async ({ params, membership }) => {
      const markdown = await getSkillMarkdown(params.skillId, { teamId: membership.teamId });
      return { markdown };
    },
    {
      params: skillParams,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: SkillMarkdownResponse, ...accessErrors },
      detail: {
        summary: 'Get skill markdown',
        description: "Get a skill's SKILL.md text.",
        ...mcpTool('get_agent_skill_markdown'),
      },
    },
  )

  // The text content of one reference file, for the editor.
  .get(
    '/teams/:teamId/agent-skills/:skillId/references/content',
    async ({ params, membership, query }) => {
      const content = await getSkillRefContent(
        params.skillId,
        { teamId: membership.teamId },
        query.path,
      );
      return { content };
    },
    {
      params: skillParams,
      query: refPathQuery,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: RefContentResponse, ...accessErrors },
      detail: {
        summary: 'Get reference file content',
        description: "Get the text of a skill's reference file by path.",
        ...mcpTool('get_agent_skill_reference'),
      },
    },
  )

  // Feeds the import picker: the caller chooses which of the found skills to add.
  .post(
    '/teams/:teamId/agent-skills/github/discover',
    ({ body }) => discoverGithubSkills(body.url),
    {
      params: teamParams,
      body: discoverSkillsBody,
      teamPermission: ['agent_skills', 'create'],
      response: { 200: DiscoveredSkillListResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Discover GitHub skills',
        description:
          'List the skills at a GitHub URL (repo, folder or file) without importing them. Each ' +
          'result has the URL that imports that skill with create_agent_skill.',
        // A lookup on GitHub: it stores nothing and reaches outside this tracker.
        ...mcpTool('discover_github_skills', { readOnlyHint: true, openWorldHint: true }),
      },
    },
  )

  .post(
    '/teams/:teamId/agent-skills',
    async ({ membership, body, set }) => {
      set.status = 201;
      return createLibrarySkill({ teamId: membership.teamId }, body);
    },
    {
      params: teamParams,
      body: createSkillBody,
      teamPermission: ['agent_skills', 'create'],
      response: { 201: SkillResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: {
        summary: 'Create an agent skill',
        description:
          'Create a skill from markdown or from a GitHub URL. A GitHub import also imports the ' +
          'markdown reference files next to SKILL.md.',
        ...mcpTool('create_agent_skill'),
      },
    },
  )

  .patch(
    '/teams/:teamId/agent-skills/:skillId',
    ({ params, membership, body }) =>
      updateSkill(params.skillId, { teamId: membership.teamId }, body),
    {
      body: updateSkillBody,
      params: skillParams,
      teamPermission: ['agent_skills', 'edit'],
      response: { 200: SkillResponse, ...commonErrors, ...errors(409, 413) },
      detail: {
        summary: 'Update an agent skill',
        description: "Update a skill's name, description or SKILL.md text.",
        ...mcpTool('update_agent_skill'),
      },
    },
  )

  .delete(
    '/teams/:teamId/agent-skills/:skillId',
    async ({ params, membership }) => {
      const ok = await deleteSkill(params.skillId, { teamId: membership.teamId });
      if (!ok) throw new HttpError(404, 'Skill not found');
      return noContent();
    },
    {
      params: skillParams,
      teamPermission: ['agent_skills', 'delete'],
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Delete an agent skill',
        description:
          'Delete a skill and its reference files. Agents that use it move to the shared workspace ' +
          'skill with the same text, else to the one of the same name, else they lose the skill.',
        ...mcpTool('delete_agent_skill'),
      },
    },
  )

  // Uploads a reference file (multipart "file" field). Executable file types are
  // rejected — a skill carries knowledge, not runnable scripts.
  .post(
    '/teams/:teamId/agent-skills/:skillId/references',
    ({ params, membership, body }) =>
      uploadSkillReference({ teamId: membership.teamId }, params.skillId, body.file),
    {
      body: uploadReferenceBody,
      params: skillParams,
      teamPermission: ['agent_skills', 'edit'],
      response: { 200: SkillResponse, ...commonErrors, ...errors(413) },
      detail: {
        summary: 'Add a reference file',
        description: 'Add a reference file to a skill.',
      },
    },
  )

  // The editor's save of a reference file.
  .patch(
    '/teams/:teamId/agent-skills/:skillId/references/content',
    ({ params, membership, body }) =>
      saveSkillReference({ teamId: membership.teamId }, params.skillId, body),
    {
      body: updateReferenceBody,
      params: skillParams,
      teamPermission: ['agent_skills', 'edit'],
      response: { 200: SkillResponse, ...commonErrors, ...errors(413) },
      detail: {
        summary: 'Update reference file content',
        description: 'Replace the text of an existing skill reference file, by path.',
        ...mcpTool('update_agent_skill_reference'),
      },
    },
  )

  .delete(
    '/teams/:teamId/agent-skills/:skillId/references',
    async ({ params, membership, query }) => {
      return deleteReference(params.skillId, { teamId: membership.teamId }, query.path);
    },
    {
      params: skillParams,
      query: refPathQuery,
      teamPermission: ['agent_skills', 'edit'],
      response: { 200: SkillResponse, ...accessErrors },
      detail: {
        summary: 'Delete a reference file',
        description: "Delete a skill's reference file by path.",
        ...mcpTool('delete_agent_skill_reference'),
      },
    },
  )

  .get(
    '/teams/:teamId/ai-agents/:agentId/skills',
    async ({ params, membership }) => {
      if (!(await agentInTeam(params.agentId, membership.teamId, agentScopeOf(membership)))) {
        throw new HttpError(404, 'Agent not found');
      }
      return listAgentSkills(params.agentId);
    },
    {
      params: agentParams,
      teamPermission: ['agent_skills', 'read'],
      response: { 200: SkillListResponse, ...accessErrors },
      detail: {
        summary: "List an agent's enabled skills",
        description: 'List the skills enabled on an agent.',
        ...mcpTool('list_ai_agent_skills'),
      },
    },
  )

  .put(
    '/teams/:teamId/ai-agents/:agentId/skills',
    async ({ params, membership, body }) => {
      if (!(await agentInTeam(params.agentId, membership.teamId, agentScopeOf(membership)))) {
        throw new HttpError(404, 'Agent not found');
      }
      await assertFullAgentAccess(membership, params.agentId);
      await setAgentSkills(params.agentId, membership.teamId, body.skillIds, body.previousSkillIds);
      return listAgentSkills(params.agentId);
    },
    {
      body: setAgentSkillsBody,
      params: agentParams,
      teamPermission: ['agent_skills', 'edit'],
      response: { 200: SkillListResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: "Set an agent's enabled skills",
        description:
          'Set the skills enabled on an agent. Ids that ' +
          "are outside the agent's team and shared workspace library are ignored. A team skill " +
          'cannot be turned on when the workspace shares a skill of the same name. Turning on the ' +
          "shared one turns off the team's.",
        ...mcpTool('set_ai_agent_skills'),
      },
    },
  );
