# Access model

How the api decides who may do what. The rules an agent must follow are in
`apps/api/AGENTS.md`. Paths are relative to `apps/api/src/`.

Access is enforced through macros in the route options. A rule that depends on the fetched row
or on the request body is checked in the handler or the service.

## Session

- `authContext` (`shared/auth-context.ts`) puts `user` on the context, and `planner.ts` applies it
  to every planner route. It reads the account through `requestUser`, which takes a session, an
  `x-api-key` header or the MCP OAuth token of a tool call.
- A request with no account gets 401. The GET routes in `PUBLIC_GET` run with `user: null`
  instead: raw attachments, avatars, `/invites/:token` and `/share/*`. A `/share/*` token reads a
  shared issue or view with no membership.
- `authContext` answers 401 for a deactivated account. `requestUser` leaves that check to its
  caller, so `/me`, which runs outside the planner, makes the check itself.
- An API key cannot manage the account: `/api/auth/*` and `/account/connected-apps` refuse it.

## Membership and workspace roles

- Access to a project comes from a `project_member` row (`owner` | `member`), from the caller's
  rank in the team that owns it and from their role in the workspace that holds it. Where several
  apply, the caller holds what they grant together.
- Owners bypass the permission matrix. The global `user.role` (`god` | `user`) does **not**:
  `getProjectAccess` never reads it. God acts through its own routes under `/god`.
- A project keeps at least one owner. `members/` answers 400, `teams/` and SCIM answer 409. The
  code enforces this; the database has no constraint for it.
- Workspace roles are `owner` and `admin`, stored in `workspace_manager`. They reach every team
  and project of the workspace without a membership row: the owner as an owner of each, an admin
  with a matrix that only reads. The table is `shared/workspace-roles.ts`.
- A team's owner and managers reach every project of the team without a `project_member` row: an
  owner as an owner of each, a manager with a matrix that only reads (`projectGrantOf` in
  `shared/workspace-roles.ts`). A plain team member reaches the projects they joined.
- `ai_agents.read` also opens the agent run and chat routes, and an internal agent's tools act
  with the agent's own key. So a workspace admin or a team manager can start a run that writes.
- **Whether the caller reaches something:** `getProjectAccess` and `getTeamAccess` in
  `shared/access.ts` merge the membership with the grant, and the project and team guards read
  them. Workspace guards read `requireWorkspaceManager`. `listProjects`, `listTeams` and `readRevs`
  take the reached teams the same way. `listProjects` and `listTeams` answer `via: 'workspace'`
  for what the caller reaches only through the workspace, and `listProjects` answers `via: 'team'`
  for what they reach through their rank in the team, with a workspace role or without one.
- Two caller checks use the rows. `agentScopeOf` gives every agent of a team only to someone who
  runs the team; anyone else, a workspace admin included, reaches agents they own and those that share a
  `project_member` row with them. A private view takes a project membership of their own
  (`via: 'member'`).
- **Whether someone else is a member:** assignees, mentions, watchers, notification recipients,
  seats, the last-owner check and SCIM read the rows. A team owner or manager with no
  `project_member` row is in no member list of the project and gets no notifications from it. A
  workspace owner or admin with no row is in no member list, gets no notifications and takes no
  seat. With a row they count as any other member. An admin holds a team row when appointed
  (`addAdmin`). The owner gets one by creating a team or a project in the workspace.

## Client roles and issue comments

In the team's project roles, create a role, choose **Client template** under **Start from**,
name it and save it. Assign it in the project's member list or invite form. The template
grants only `work_items.read` and `issue_comments.create`. Check the person's effective access
before inviting them. A higher team or workspace rank still grants its usual access.

The template gives access to **all readable project issues and their ordinary data**, including
time entries, estimates, custom fields and attachments. Use a separate project if those details
must remain private. Uploading attachments still requires issue editing.

- Ordinary comments are part of the issue feed. Reading them requires `work_items.read`.
  `issue_comments.create` allows comments, replies, reactions and editing or deleting one's
  own comments. Only an owner may change another person's comment. Deleting a comment
  without issue edit permission keeps replies and moves them up a level. Mentions and replies
  by comment-only members cannot start agent runs. The usual notification, webhook and
  repository delivery rules apply to ordinary comments.
- A role saved without an `issue_comments` entry inherits its create flag from
  `work_items.edit`. An explicit false stays false. Both comment resources require issue read
  access. `internal_comments.create` also requires `internal_comments.read`.
- The **Internal comments** panel is separate from the activity feed. The default Member
  role with issue editing gets read and create. Custom roles need explicit grants.
  Owners have full access. Workspace admins and team managers inherit read access.
  The panel accepts plain text up to 10,000 characters. Only the author with create access
  can edit or remove an entry. Internal comments send no notifications and start no runs.
  They stay out of the feed, project export, public shares, webhooks and Git sync.
- GET and POST use `/issues/:issueId/internal-comments`. PATCH and DELETE append
  `/:commentId`. Every request includes the original `projectId` query parameter. GET returns
  `{ items, rev }`, newest first, up to 50 entries. Pass the last id as `before` to read older
  entries. POST and PATCH accept `{ body }`. An issue move leaves the discussion in its
  original project. It becomes visible again if the issue returns. A stale write with the
  previous project id fails. Deleting the issue or its original project deletes the entries.

## Guards

- **`:projectKey` routes:** `.use(guards)`, set one macro, read the resolved `project` from
  context.
  - `projectMember: true`: any member.
  - `permission: ["<resource>", "<action>"]`: the role matrix.
  - `projectOwner: true`: an owner of the project.
  - `projectAdmin: true`: an owner of the project, or an owner or manager of its team.
  - `teamRunsProject: true`: an owner or manager of its team.
  - `memberAdmin`, `memberSelfOrAdmin`: see [Member lists](#member-lists).
  - `feature: "<section>"` goes beside them and closes the route while the project has that
    section off. A route that belongs to two sections takes both in an array.
- **Team routes:** `teamMember`, `teamManager`, `teamOwner` and `teamPermission` inject
  `membership`.
- **Workspace routes:** `workspaceManager`, `workspaceOwner` and `workspaceScim` inject `standing`.
- **Entity-by-id routes** (`PATCH /issues/:issueId`): define a local macro with
  `entityGuard(resource, notFound, resolveProjectId, feature?)` and set it in the route options
  (`workItem: "edit"`). It injects `projectId` and runs `assertPermission` and
  `assertReachable`.
- **A handler that checks a permission itself** spreads `requiresPermission([...])` into its
  `detail`, so the MCP tool table still reports the requirement: `GET /issues/:issueId`, and
  `PATCH` and `DELETE /views/:viewId`.
- **A route that resolves the project itself** runs one of two checks on it.
  `assertReachable` covers the run binding, the MCP toggle, the optional section and writes to an
  archived project. `assertMcpAllowed` covers only the run binding and the MCP toggle, so a route
  that writes and uses it also calls `assertWritable`.
- **`POST /issues/:issueId/move`** checks the target project in the `moveTarget` macro, which reads
  `projectId` from the body and asserts `work_items` `create`. `GET
/projects/:projectKey/issues/:sequenceNumber` asserts the read permission on the issue's project
  when an old number resolved to an issue now in another project.
- **MCP toggle** (`assertMcpEnabled`): the team switch, then the project flag. It applies only to
  calls through `POST /mcp`, and an internal agent's run skips it. Team macros apply only the team
  switch. Workspace macros apply neither.
- **Run binding:** the run's tool dispatch sets `x-agent-project` to the run's projects: one for a
  run in a project, several for a chat across projects. A check above refuses an object outside
  them (403). On `:projectKey` routes the dispatch sets `projectKey` for a run with one project; a
  chat across projects passes the key the model chose. The dispatch refuses a path parameter of `.`
  or `..` (400). Cross-project lists and `GET /projects` filter by `boundProjectIds`.
- **`x-permission`:** a guard built on one matrix pair publishes it on the route's OpenAPI detail,
  and `mcp/generate.ts` reads it there. These are `permission`, `memberAdmin`, `memberSelfOrAdmin`,
  `teamPermission` and `entityGuard`. Guards that check only a standing publish nothing, and
  neither do `worklog`, `comment`, `moveTarget` and `viewableAttachment`, whose rule depends on the
  row or the target. The value is one pair, so it can understate a route: `move_issue` reports
  `work_items` `delete` and omits `create` on the target.

## Workspaces and teams

- **Team creation** (`POST /teams`, `assertMayCreateTeam` in `modules/workspaces/service.ts`): the
  workspace named by `workspaceId` decides through `teamCreation`, which only its owner sets.
  `owner` (the default) lets its owner, `managers` also its admins, `members` also anyone in one of
  its teams. An agent's bot user never creates one. Anyone else gets 403, god included.
- A team is in the workspace named when it was created. Its creator is its team owner and need not
  own the workspace. Everyone in a workspace's teams shares that workspace.
- **Public links** (`projectSharingEnabled` in `modules/workspaces/service.ts`): three settings
  decide whether a project's links open and a new one can be made. God sets the instance's
  (`/god/sharing-settings`). The workspace's owner and admins set `sharingEnabled`. Only its owner
  sets `sharingTeamsOnly` and the chosen teams. While any of them closes a project, its links
  answer 404 and a new link gets 403. Revoking still works. The tokens stay, so the same links open
  when sharing is on again.
- **Personal workspaces:** no route creates a workspace. While a build allows them
  (`setPersonalWorkspaces`, off by default) and `personalWorkspaces` is on in the auth settings (the
  default), a person who owns none gets one at sign-up, or on the next request through
  `ensurePersonalWorkspace` in `authContext`. Otherwise only god gets one, anyone else works in the
  teams they are added to, and the workspaces people already own stay. God mode shows the setting
  locked while the build does not allow them (`personalWorkspacesAvailable`). An agent's bot user
  never owns one.
- **Account deletion** (`deleteAccount`): god and the instance's SCIM provider delete an account.
  There is no self-delete, and the instance owner cannot be deleted. A workspace the account owned
  is deleted with all its teams while it holds no project, AI agent, initiative, Docs page or shared
  skill. Any other passes to the instance owner. No core route changes a workspace's owner otherwise. In every
  workspace, the teams and projects the account owned alone pass to the workspace's owner
  (`releaseWorkspaces` in `modules/teams/service.ts`).
- **Workspace deletion** (`DELETE /workspaces/:workspaceId`, `workspaceDeletion` in
  `modules/workspaces/service.ts`): the owner deletes a workspace that has no initiative and whose
  teams hold no project and no AI agent. Any other answers 409. Deletion removes all skills and
  Docs pages, including private pages.
- **Team deletion** (`DELETE /teams/:teamId`): a team owner deletes a team that holds no project
  and no AI agent. The workspace's owner deletes it with its Docs pages, private ones included. For
  any other team owner, a team with a Docs page answers 409.
- **Locked workspaces** (`shared/workspace-locks.ts`): a person owns as many workspaces as
  `getOwnedWorkspaceLimit` gives, one unless a build raises it. Past it, the oldest stay open and
  the rest are locked: their teams, projects and settings answer 403 `WORKSPACE_LOCKED` to whoever
  has access to them, they are left out of the project list, the lists across projects, the inbox
  and what an account links to its projects (notification settings, git accounts, Slack and
  Discord), their public links and file addresses answer 404, their invites are not listed and
  cannot be accepted, and an invite's link says the workspace is locked, and their git webhooks
  change nothing. Their agent runs and chat answers fail, external ones too, unless already under
  way, their schedules run nothing and their issues are not archived by themselves. `GET
  /workspaces` marks them `locked`, with no team to create. Nothing in them is deleted, and they
  open again once the limit is raised. A workspace the instance owner took over from a deleted
  account (`workspace.inherited`) counts against no limit; handed over, it counts against the new
  owner's. A build may lock workspaces of its own as well (`setWorkspaceLocks`: the ids, asked on
  every check, and its reason), as one whose workspaces are paid for one by one locks those not
  paid for. They are locked in the same way, a request or a run there is told the build's reason
  in place of the limit's, and the web app shows `WorkspaceLocked` of `@/cloud` in their pages,
  which such a build replaces.
- **SCIM** is set up in god mode (`/god/scim`) for the instance. The `workspaceScim` routes are the
  workspace owner's, and answer 403 unless SCIM is set up per workspace. See `docs/dev/scim.md`.

## Joining a project

- **A member of the team** is added directly (`POST /projects/:projectKey/members`, with
  `members_manage` `create`). Someone outside the team gets 400.
- **Anyone else** joins through an invite, an accepted request to join or auto-join, which put
  them in the team as well. Creating a project, attaching an agent, SCIM and the hand-over of sole
  ownership write rows without any of them.
- **Who invites:** a project invite takes `memberAdmin: ["members_invite", "create"]`, a team
  invite (`POST /teams/:teamId/invites`) takes `teamManager`.
- An invite belongs to its address: accepting takes a session with that email, otherwise 403.
- One pending invite per (project, email), and one pending team invite with no project per (team,
  email). Partial unique indexes answer 409, so an address can hold one of each.
- An address already in the project or the team gets 409. A team member is added from the member
  list. Accepting also refuses someone who joined the project in the meantime (409
  `ALREADY_PROJECT_MEMBER`), and never lowers a team rank.
- Inviting the address again, or renewing (`.../invites/:inviteId/renew`), replaces an expired
  invite with a new one under a new link. A link is never rewritten. An expired invite is not
  accepted, and the email routes refuse it. A project invite email already in the outbox can still
  go out after expiry.
- **Address policy** (`modules/invites/email-policy.ts`, 400 `EMAIL_DOMAIN_NOT_ALLOWED`) runs on
  create and renew. By default an address with an account passes, and one without passes when its
  domain is in `allowedEmailDomains` (an empty list allows all). It does not read `registration`,
  so an invite can go to an address that cannot register on a closed instance.
  `GET /teams/:teamId/invites/candidates` leaves out whom the policy refuses, and answers 403 while
  `inviteSearch` is off (the default).

## Requests to join a workspace

A person outside a workspace asks to join it. The workspace's responders accept or decline the
request in the inbox.

### Who may ask

- An account asks only while personal workspaces are off. Otherwise the api answers 403.
- Where `requireEmailVerification` is on, the address must be confirmed first. Otherwise the api
  answers 403.
- An agent's bot user never asks. The api answers 403.
- The account asks a workspace that is not locked and has an owner. The account is in none of the
  workspace's teams and holds no role in it. Any other workspace answers 409.
- A workspace that the confirmed address holds an invite to answers 409 too: the invite is the way
  in.
- When the person asks again, a pending or declined request stays as it is. An accepted request
  becomes pending again, because the person has left since.

### Who answers

The workspace setting `joinRequestResponders` names the responders. Only the workspace's owner
changes it.

| `joinRequestResponders` | Responders                                                     |
| ----------------------- | -------------------------------------------------------------- |
| `owner` (the default)   | the owner                                                      |
| `managers`              | the owner and every admin                                      |
| `chosen`                | the admins the owner marks, or the owner while none is marked  |

- Nobody answers their own request. That includes an admin who asked before being appointed.
- Responders get the request in the inbox and by email. The email goes out through the instance's
  provider, in each responder's language. Past 10 requests to a workspace in an hour, the next
  ones come to the inbox alone.
- When the responders change, the new ones get every pending request in the inbox, without an
  email. They change with the setting, an admin added or removed, a transfer of the workspace and
  a deleted account.
- In a locked workspace, the api answers 403 to the responders.

### Answers

- Accepting names an open project of the workspace and a role of its team. Without a role, the
  person gets the team's default role.
- The person joins the team as a `member` and the project on that role. An email tells them.
- A responder accepts with the owner's rights, so an admin needs no grant of their own. The seat
  limit applies.
- A responder declines a pending request and reopens a declined one. A second answer gets 409.

## Auto-join

God names a target in the auth setting `autoJoin`: a team, a rank in it (`member` or `manager`),
and optionally an open project of the team with a role. Saving a target that does not exist
answers 400.

- A new account joins the target once, when the account is set up (see
  [Account set-up](auth.md#account-set-up)).
- The account does not join while personal workspaces are on, while its address holds an invite,
  or when it is in a team already.
- A target deleted or archived since, a locked workspace or no free seat leaves the account
  outside. The person then asks to join. Set-up does not run again.

## Member lists

- `memberAdmin: ["members_manage", "<action>"]` passes on the role matrix, or for an owner or
  manager of the team without a `project_member` row. List, candidates, add and assign a role use
  it. Nobody changes their own role (400).
- **Add from the team:** a `project_member` row stands on a `team_member` row in the owning team.
  The add checks the team row again and inserts the project row under the row lock on `team` that
  removing a member, leaving, `dropWorkspaceMemberships` and SCIM's `dropUnusedTeamMembership`
  take. An add that overlaps one of them answers 400 once the person is out of the team. SCIM
  checks that no project row is left in the team under the same lock, so it keeps the team row
  when the add got in first. SCIM's own grant, accepting an invite, and joining through a join
  request or auto-join write the team row and the project row under that lock too.
- `memberSelfOrAdmin` is on the two other `:userId` routes, describe and remove. A member acts on
  their own row, leaving the project or saying what they do in it, with no member permission.
  Anyone else needs what `memberAdmin` asks for.
- **Project `owner`:** an owner bypasses the matrix, so the member permission does not hand it out.
  Adding, promoting, demoting, removing and inviting an owner take an owner of the project, or an
  owner or manager of its team (`assertProjectAdmin`, and `mayGrantInviteRanks` for an invite).
- **Team ranks** (`setTeamMemberRole`): a team owner or manager sets a non-owner to `member` or
  `manager`. Only a team owner grants or takes `owner`, invites `owner` or `manager`, or removes a
  member. Nobody changes their own rank.
- **Invite sender:** `mayGrantInviteRanks` runs when the invite is made and again when it is
  accepted, so a sender who was demoted or deleted leaves the link refused (409). It covers project
  `owner` and a team rank above `member`. A plain or custom-role link stays valid. Removing the
  sender from the team deletes their pending invites there (404).
- **Member roles:** adding, re-roling, inviting or renewing goes through
  `assertGrantablePermissions` on the role it grants: the `roleId`, or the default role when there
  is none. It refuses a role that grants more than the granter holds. A project owner, or an owner
  or manager of the team, is not capped. The project's invite list hides the link of an invite
  whose role the viewer could not grant.

## SCIM rows

- `project_member.source` is `'scim'` for a row the sync made, and `'invite'` for every other row.
  `modules/scim/reconcile.ts` writes, re-roles and removes only its own `'scim'` rows. `members/`
  refuses to re-role or remove one (409), the owner leaving included, because the next sync would
  undo the change. Its description can be edited.
- A project membership from the sync comes with a `team_member` row in the owning team, added as a
  plain member with `source: 'scim'`. That row is removed once the person has no project row of any
  source in the team. A row someone else created, or one whose rank was raised, stays, and a rank
  of manager or owner keeps the access to the team's projects that it grants.
- `teams/` refuses to remove or leave a `'scim'` row of rank `member` (409). Its rank can be
  changed: the rank is the team's to set, the membership is the identity provider's.
- A workspace's provider, on deactivate or delete, removes every team and project row of that
  person in the workspace, of any source (`dropWorkspaceMemberships`). What they owned alone passes
  to the workspace owner.
- A SCIM group mapping can grant `owner` on a project, outside `assertProjectAdmin`. It is set up in
  god mode and on the `workspaceScim` routes.
