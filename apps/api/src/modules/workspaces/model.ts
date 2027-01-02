import { t } from 'elysia';
import { SLUG_PATTERN } from '@repo/db';
import { MAX_CONCURRENT_RUNS } from '#modules/settings/service';
import { JOIN_REQUEST_RESPONDERS } from '#shared/join-request-responders';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { TEAM_CREATION } from './service';

export const workspaceParams = t.Object({ workspaceId: t.Numeric() });

export const workspaceManagerParams = t.Object({ workspaceId: t.Numeric(), userId: t.String() });

export const updateWorkspaceBody = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 60 })),
  slug: t.Optional(
    t.String({
      pattern: SLUG_PATTERN,
      description:
        "The workspace's segment in web URLs: lower-case letters, digits and hyphens, " +
        'starting with a letter, 2 to 40 characters. No team or other workspace may have it. ' +
        'Links with the old one stop working. Only the owner changes it.',
    }),
  ),
  color: t.Optional(t.Nullable(t.String({ pattern: '^#[0-9a-fA-F]{6}$' }))),
  // t.UnionEnum defaults to its first value, which would fill in the setting for a
  // request that leaves it out; the update is partial.
  teamCreation: t.Optional(
    t.UnionEnum([...TEAM_CREATION], {
      default: undefined,
      description:
        'Who creates teams: the owner alone, the owner and admins, or anyone in its teams. ' +
        'Only the owner changes it.',
    }),
  ),
  maxConcurrentRuns: t.Optional(
    t.Integer({
      minimum: 0,
      maximum: MAX_CONCURRENT_RUNS,
      description:
        'Runs of its internal agents in flight at once; the rest wait in the queue. 0 sets ' +
        'no limit of its own. At most maxConcurrentRunsCap. Only the owner changes it.',
    }),
  ),
  sharingEnabled: t.Optional(
    t.Boolean({
      description:
        'Whether its projects may have public links. Off closes the links it has until it ' +
        'is on again. Refused while the instance has sharing off.',
    }),
  ),
  sharingTeamsOnly: t.Optional(
    t.Boolean({
      description: 'Whether only the teams in sharingTeamIds may share. Only the owner changes it.',
    }),
  ),
  sharingTeamIds: t.Optional(
    t.Array(t.Integer(), {
      description:
        'The teams of this workspace that may share while sharingTeamsOnly is on. Replaces ' +
        'the list. Only the owner changes it.',
    }),
  ),
  joinRequestResponders: t.Optional(
    t.UnionEnum([...JOIN_REQUEST_RESPONDERS], {
      default: undefined,
      description:
        'Who answers requests to join: the owner, the owner and every admin, or the managers ' +
        'in joinRequestResponderIds, the owner while that list is empty. One who answers adds ' +
        'the person to any project of the workspace. Only the owner changes it.',
    }),
  ),
  joinRequestResponderIds: t.Optional(
    t.Array(t.String(), {
      description:
        'The owner and admins who answer while joinRequestResponders is chosen. Replaces the ' +
        'list. Only the owner changes it.',
    }),
  ),
});

export const addManagerBody = t.Object({ userId: t.String() });

export const searchQuery = t.Object({
  search: t.Optional(t.String({ description: 'Matches the name or the address.' })),
});

const workspaceRole = t.Union([t.Literal('owner'), t.Literal('admin')]);

export const WorkspaceListResponse = t.Array(
  t.Object({
    id: t.Number(),
    name: t.String(),
    slug: t.String(),
    previousSlug: t.Nullable(t.String(), {
      description: 'The slug before the last change. Web paths with it lead to the current one.',
    }),
    role: t.Nullable(workspaceRole, {
      description: 'Your standing in the workspace; null when you are only in a team of it.',
    }),
    color: t.Nullable(t.String()),
    image: t.Nullable(t.String()),
    canCreateTeam: t.Boolean(),
    locked: t.Boolean({
      description: 'Its owner owns more workspaces than this instance allows: nothing in it opens.',
    }),
  }),
);

export const WorkspaceResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  slug: t.String(),
  previousSlug: t.Nullable(t.String(), {
    description: 'The slug before the last change. Web paths with it lead to the current one.',
  }),
  role: workspaceRole,
  managerCount: t.Number(),
  color: t.Nullable(t.String()),
  image: t.Nullable(t.String()),
  teamCreation: t.UnionEnum([...TEAM_CREATION]),
  joinRequestResponders: t.UnionEnum([...JOIN_REQUEST_RESPONDERS]),
  maxConcurrentRuns: t.Number(),
  maxConcurrentRunsCap: t.Number({
    description: 'The highest maxConcurrentRuns the instance allows it; 0 when it sets none.',
  }),
  sharingAvailable: t.Boolean({
    description: 'Whether the instance allows public links. Off, the settings below do not apply.',
  }),
  sharingEnabled: t.Boolean(),
  sharingTeamsOnly: t.Boolean(),
  sharingTeams: t.Array(t.Object({ id: t.Number(), name: t.String(), selected: t.Boolean() })),
  deletion: t.UnionEnum(['allowed', 'work'], {
    description:
      'Whether the owner may delete it: work while it has an initiative or a team of it holds ' +
      'a project or an AI agent. Its Docs pages go with it.',
  }),
  pageCount: t.Number({
    description: "How many pages the workspace's own Docs and its teams' own Docs hold.",
  }),
  privatePageCount: t.Number({ description: 'How many of those pages are private.' }),
});

const person = {
  userId: t.String(),
  name: t.String(),
  email: t.String(),
  image: t.Nullable(t.String()),
};

export const workspaceMemberQuery = t.Object({ ...searchQuery.properties, ...pageQueryFields });

export const WorkspaceMemberPageResponse = pageResponse(
  t.Object({
    ...person,
    teams: t.Array(
      t.Object({
        teamId: t.Number(),
        role: t.UnionEnum(['owner', 'manager', 'member']),
        source: t.UnionEnum(['invite', 'scim']),
        scimProtected: t.Boolean({
          description:
            'True for team owners when SCIM prevents removal or a move. False for other viewers.',
        }),
        joinedAt: t.String(),
      }),
    ),
  }),
);

export const addWorkspaceMemberToTeamBody = t.Object({
  teamId: t.Integer({ minimum: 1 }),
  fromTeamId: t.Optional(t.Integer({ minimum: 1 })),
});

export const WorkspaceManagerListResponse = t.Array(
  t.Object({
    ...person,
    role: workspaceRole,
    answersJoinRequests: t.Boolean({
      description: 'Picked to answer requests to join while joinRequestResponders is chosen.',
    }),
  }),
);

export const WorkspaceCandidateListResponse = t.Array(t.Object(person));

export const scimGroupParams = t.Object({ workspaceId: t.Numeric(), groupId: t.String() });
