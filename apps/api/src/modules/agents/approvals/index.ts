import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { teamParams } from '#modules/teams/model';
import { requireBrowserSession, requireUser, type AuthUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { paginate } from '#shared/pagination';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { idList } from '#shared/schemas';
import { resolveDiscussion } from '#modules/discussions/service';
import { initiativeIssueProjects } from '#modules/initiatives/access';
import { isAgentUser } from '../core/service';
import { isOnWorkItems } from './access';
import { listApprovalActionOptions, listApprovalActions } from './actions';
import { approve, assign, reject } from './decide';
import {
  ApprovalActionOptionsResponse,
  ApprovalActionPageResponse,
  approvalActionsQuery,
  ApprovalCountResponse,
  ApprovalListResponse,
  approvalParams,
  ApprovalResponse,
  assignBody,
  countApprovalsQuery,
  decideBody,
  listApprovalsQuery,
  PersonListResponse,
  setApprovalActionsBody,
} from './model';
import { setRules } from './rules';
import {
  assertDecides,
  countApprovals,
  decidedDto,
  findApproval,
  getApproval,
  listApprovals,
  listAssignees,
} from './service';

const PAGE_SIZE = 25;

// Only a person signed in to the app decides: a client with someone's API key may be an agent.
async function requirePerson(user: AuthUser | null, request: Request): Promise<string> {
  const message = 'Only a person signed in to the app can do this';
  requireBrowserSession(request, message);
  const { id } = requireUser(user);
  if (await isAgentUser(id)) throw new HttpError(403, message);
  return id;
}

const channelOf = (channel: 'agents' | number | undefined) =>
  channel === 'agents' ? null : channel;

export const agentApprovalRoutes = new Elysia({
  name: 'agent-approvals',
  detail: { tags: ['Agent Approvals'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/agent-approvals',
    async ({ query, user, request }) => {
      const { channel, limit, cursor, projectIds, teamIds, ...filter } = query;
      const { issueId, documentId, initiativeId } = filter;
      const userId = requireUser(user).id;
      if (issueId != null) await resolveDiscussion('issue', issueId, user, request);
      if (documentId != null) await resolveDiscussion('document', documentId, user, request);
      let initiativeProjectIds: number[] | undefined;
      if (initiativeId != null) {
        const target = await resolveDiscussion('initiative', initiativeId, user, request);
        if (target.kind === 'initiative') {
          const { workspaceId } = target.owner;
          const { headers } = request;
          initiativeProjectIds = await initiativeIssueProjects(workspaceId, userId, headers);
        }
      }
      return listApprovals(
        userId,
        {
          ...filter,
          initiativeProjectIds,
          projectIds: idList(projectIds),
          teamIds: idList(teamIds),
          channelId: channelOf(channel),
        },
        { limit: limit ?? PAGE_SIZE, cursor },
      );
    },
    {
      query: listApprovalsQuery,
      response: { 200: ApprovalListResponse, ...commonErrors },
      detail: {
        summary: 'List approval requests',
        description:
          'List the actions agents asked a person to approve, newest first: the ones that wait ' +
          'for you, that an agent asked for while it worked for you, and every one of the teams ' +
          'you run and the projects you own. By an issue, a page or an initiative it also lists ' +
          'those its comments tell of, for an initiative also the comments of its issues in the ' +
          'projects you can read, without what the agent sent if you cannot open the request.',
      },
    },
  )

  .get(
    '/agent-approvals/count',
    async ({ query, user, request }) => {
      const { issueId, documentId } = query;
      if (issueId != null) await resolveDiscussion('issue', issueId, user, request);
      if (documentId != null) await resolveDiscussion('document', documentId, user, request);
      return countApprovals(requireUser(user).id, {
        workspaceId: query.workspaceId,
        projectIds: idList(query.projectIds),
        teamIds: idList(query.teamIds),
        issueId,
        documentId,
        channelId: channelOf(query.channel),
      });
    },
    {
      query: countApprovalsQuery,
      response: { 200: ApprovalCountResponse, ...commonErrors },
      detail: {
        summary: 'Count approval requests',
        description:
          'Count the requests you can open. By an issue or a page it counts those about it and ' +
          'those its comments tell of.',
      },
    },
  )

  .get(
    '/agent-approvals/:approvalId',
    ({ params, user }) => getApproval(params.approvalId, requireUser(user).id),
    {
      params: approvalParams,
      response: { 200: ApprovalResponse, ...commonErrors },
      detail: {
        summary: 'Get an approval request',
        description:
          'Get what a person decided on an action you asked to approve, and what the action ' +
          'answered once it was done.',
        ...mcpTool('get_agent_approval'),
      },
    },
  )

  .get(
    '/agent-approvals/:approvalId/assignees',
    async ({ params, user }) => {
      const asked = await getApproval(params.approvalId, requireUser(user).id);
      const issueId = asked.issue?.id ?? null;
      return listAssignees(asked, isOnWorkItems({ action: asked.action, issueId }));
    },
    {
      params: approvalParams,
      response: { 200: PersonListResponse, ...commonErrors },
      detail: { summary: 'List who can decide on an approval request' },
    },
  )

  .post(
    '/agent-approvals/:approvalId/decision',
    async ({ params, body, user, request }) => {
      const userId = await requirePerson(user, request);
      const asked = await assertDecides(params.approvalId, userId);
      const decide = body.approve ? approve : reject;
      const decided = await decide(params.approvalId, userId, body.comment?.trim() || null);
      return (await findApproval(params.approvalId, userId)) ?? decidedDto(asked, decided);
    },
    {
      params: approvalParams,
      body: decideBody,
      response: { 200: ApprovalResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Approve or reject an action',
        description:
          'Approve an action, which carries it out as the agent sent it and answers whether it ' +
          'failed, or reject it. The agent goes on with its work once none of its requests ' +
          'waits.',
      },
    },
  )

  .put(
    '/agent-approvals/:approvalId/assignee',
    async ({ params, body, user, request }) => {
      const userId = await requirePerson(user, request);
      await assertDecides(params.approvalId, userId);
      await assign(params.approvalId, body.userId, userId);
      return noContent();
    },
    {
      params: approvalParams,
      body: assignBody,
      response: { 204: t.Void(), ...commonErrors, ...errors(409) },
      detail: { summary: 'Give an approval request to another person' },
    },
  )

  .get(
    '/teams/:teamId/approval-actions',
    ({ membership, query }) =>
      paginate(query, async ({ limit, offset }) => {
        const rows = await listApprovalActions(membership.teamId, {
          search: query.search,
          groups: query.group?.split(','),
        });
        return { items: rows.slice(offset, offset + limit), total: rows.length };
      }),
    {
      params: teamParams,
      query: approvalActionsQuery,
      teamPermission: ['agent_tools', 'read'],
      response: { 200: ApprovalActionPageResponse, ...commonErrors },
      detail: {
        summary: 'List the actions a person approves first',
        description: "List the actions the team's agents take only once a person approves them.",
      },
    },
  )

  .get(
    '/teams/:teamId/approval-actions/options',
    ({ membership }) => listApprovalActionOptions(membership.teamId),
    {
      params: teamParams,
      teamPermission: ['agent_tools', 'read'],
      response: { 200: ApprovalActionOptionsResponse, ...accessErrors },
      detail: {
        summary: 'List the actions of agents',
        description:
          "List what the team's agents can change, in the app and with the configured tools, " +
          'and whether a person approves it first.',
      },
    },
  )

  .put(
    '/teams/:teamId/approval-actions',
    async ({ membership, body, user, request }) => {
      await requirePerson(user, request);
      await setRules(membership.teamId, body.actions, body.ask);
      return noContent();
    },
    {
      params: teamParams,
      body: setApprovalActionsBody,
      teamPermission: ['agent_tools', 'edit'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Set which actions a person approves first' },
    },
  );
