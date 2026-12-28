import { db, project } from '@repo/db';
import { inArray } from 'drizzle-orm';
import { memberPermissions } from '#shared/member-roles';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import type { ProjectAccess, TeamAccess } from '#shared/workspace-roles';
import { mapColumn, stateTypeOrder } from '#modules/columns/service';
import { mapField, mapOption } from '#modules/custom-fields/service';
import { mapTemplate } from '#modules/issue-templates/service';
import { mapIssueType } from '#modules/issue-types/service';
import { mapLabel, mapLabelGroup } from '#modules/labels/service';
import { toAssigneeCandidates } from '#modules/members/service';
import { getSharingSettings } from '#modules/settings/service';
import { sharingAllowed } from '#modules/workspaces/service';
import type { ProjectRow } from './service';

// Each project with its columns, types, labels, fields, templates and members, in one query.
function loadSetups(projectIds: number[]) {
  return db.query.project.findMany({
    where: inArray(project.id, projectIds),
    columns: { id: true },
    with: {
      team: {
        columns: { sharingSelected: true },
        with: {
          workspace: { columns: { id: true, sharingEnabled: true, sharingTeamsOnly: true } },
        },
      },
      columns: { orderBy: (c, { asc }) => [stateTypeOrder(c.stateType), asc(c.position)] },
      issueTypes: { orderBy: (t, { asc }) => asc(t.position) },
      labels: { orderBy: (l, { asc }) => asc(l.name) },
      labelGroups: { orderBy: (g, { asc }) => asc(g.name) },
      customFields: {
        orderBy: (f, { asc }) => asc(f.position),
        with: { options: { orderBy: (o, { asc }) => asc(o.position) } },
      },
      issueTemplates: {
        orderBy: (t, { asc }) => asc(t.id),
        with: { labels: { columns: { labelId: true } } },
      },
      members: {
        columns: { userId: true, role: true, description: true },
        extras: (member) => ({ permissions: memberPermissions(member).as('permissions') }),
        with: {
          user: { columns: { name: true, email: true, username: true, image: true, active: true } },
          agent: {
            columns: {
              username: true,
              kind: true,
              ownerUserId: true,
              runnerScope: true,
              triggerOnMention: true,
            },
          },
        },
      },
    },
  });
}

type Setup = Awaited<ReturnType<typeof loadSetups>>[number];

// The project's people and agents: an agent's bot user is a member row with `agent` set.
function assignees(members: Setup['members']) {
  const people = members.flatMap(({ agent, user, ...member }) =>
    agent ? [] : [{ ...member, ...user }],
  );
  const agents = members.flatMap(({ agent, user, userId }) =>
    agent
      ? [
          {
            userId,
            name: user.name,
            email: user.email,
            image: user.image,
            active: user.active,
            username: agent.username,
            agentKind: agent.kind,
            ownerUserId: agent.ownerUserId,
            runnerScope: agent.runnerScope,
            triggerOnMention: agent.triggerOnMention,
          },
        ]
      : [],
  );
  return toAssigneeCandidates(people, agents);
}

// The setup of several projects in one query. The result puts one project's setup together
// with the caller's access to it.
export async function projectScaffolds(projects: ProjectRow[]) {
  const [setups, sharing, locked] = await Promise.all([
    loadSetups(projects.map((p) => p.id)),
    getSharingSettings(),
    lockedWorkspaceIds(),
  ]);
  const setupOf = new Map(setups.map((setup) => [setup.id, setup]));
  return (project: ProjectRow, access: ProjectAccess, teamAccess: TeamAccess | null) => {
    const setup = setupOf.get(project.id);
    const workspace = setup?.team.workspace;
    return {
      project,
      columns: setup?.columns.map(mapColumn) ?? [],
      issueTypes: setup?.issueTypes.map(mapIssueType) ?? [],
      labels: setup?.labels.map(mapLabel) ?? [],
      labelGroups: setup?.labelGroups.map(mapLabelGroup) ?? [],
      assignees: setup ? assignees(setup.members) : [],
      customFields: setup?.customFields.map((f) => mapField(f, f.options.map(mapOption))) ?? [],
      issueTemplates:
        setup?.issueTemplates.map((t) =>
          mapTemplate(
            t,
            t.labels.map((l) => l.labelId),
          ),
        ) ?? [],
      viewer: { role: access.role, teamRole: teamAccess?.role ?? null, via: access.via },
      permissions: access.permissions,
      sharingEnabled:
        sharing.enabled &&
        !!setup &&
        !!workspace &&
        sharingAllowed(
          {
            workspaceId: workspace.id,
            enabled: workspace.sharingEnabled,
            teamsOnly: workspace.sharingTeamsOnly,
            selected: setup.team.sharingSelected,
          },
          locked,
        ),
    };
  };
}
