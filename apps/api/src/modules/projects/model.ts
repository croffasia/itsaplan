import { t, type Static } from 'elysia';
import { PROJECT_KEY_PATTERN } from './key';
import { PROJECT_FEATURES } from '#shared/features';
import { ColumnResponse } from '#modules/columns/model';
import { CustomFieldResponse } from '#modules/custom-fields/model';
import { IssueTemplateResponse } from '#modules/issue-templates/model';
import { IssueTypeResponse } from '#modules/issue-types/model';
import { LabelGroupResponse, LabelResponse } from '#modules/labels/model';
import { BoardResponse } from '#modules/issues/model';
import { CycleOptionListResponse } from '#modules/cycles/model';
import { PermissionMatrixSchema } from '#shared/permissions';
import { AccessViaSchema } from '#shared/workspace-roles';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { ISSUE_TYPE_PRESET_KEYS } from './service';
import { COPY_INCLUDE_KEYS } from './copy';

// The description goes into the system prompt of every agent run, where it costs
// input tokens each time, so it is capped on the way in and cut again in the prompt.
export const PROJECT_DESCRIPTION_LIMIT = 2000;

// The name is in the same prompt, once per project the agent reaches. Teams and
// workspaces cap their names at the same length.
const projectName = t.String({ minLength: 1, maxLength: 60 });

const projectKey = t.String({
  pattern: PROJECT_KEY_PATTERN,
});

const projectBody = t.Object({
  key: projectKey,
  name: projectName,
  description: t.Optional(t.String({ maxLength: PROJECT_DESCRIPTION_LIMIT })),
});

// Create adds the issue-type preset: which set of types the new project starts with.
// Omitted → "general" (a single Task). Copy takes its types from the source project,
// and a project created from a template from the template, so the preset applies to
// neither.
export const createProjectBody = t.Composite([
  projectBody,
  t.Object({
    preset: t.Optional(t.Union(ISSUE_TYPE_PRESET_KEYS.map((k) => t.Literal(k)))),
    templateId: t.Optional(
      t.Integer({
        description:
          'Template from list_project_templates to ' +
          'create the project from. preset is then ignored.',
      }),
    ),
  }),
]);

// Which parts of a source project a copy carries over. A key the core does not name
// selects a section an extension of the api adds.
export const copyInclude = t.Optional(
  t.Object(Object.fromEntries(COPY_INCLUDE_KEYS.map((k) => [k, t.Optional(t.Boolean())])), {
    additionalProperties: t.Boolean(),
  }),
);

// Copy adds an optional selection of which parts of the source project to carry over.
// Omitted → the source project's structure (states, types, labels, custom fields,
// issue templates, views, dashboards, documents, actions). Each flag maps to a project
// section menu; the service force-enables dependencies.
export const copyProjectBody = t.Composite([projectBody, t.Object({ include: copyInclude })]);

export const updateProjectBody = t.Object({
  key: t.Optional(projectKey),
  name: t.Optional(projectName),
  description: t.Optional(t.String({ maxLength: PROJECT_DESCRIPTION_LIMIT })),
});

export const ProjectPreferencesResponse = t.Object({
  isFavorite: t.Boolean(),
  isHidden: t.Boolean(),
});

export const updateProjectPreferencesBody = t.Object(
  {
    isFavorite: t.Optional(t.Boolean()),
    isHidden: t.Optional(t.Boolean()),
  },
  { minProperties: 1 },
);

const projectSearch = t.Optional(
  t.String({
    description: 'Case-insensitive text in the project key, name or description.',
  }),
);
const projectSort = t.Optional(
  t.UnionEnum(['key', 'name', 'created', 'activity'], {
    description:
      "'created' and 'activity' sort newest first. 'activity' " +
      'puts projects with no activity last. Ties sort by key.',
  }),
);
const projectTeamId = t.Optional(
  t.Numeric({
    minimum: 1,
    multipleOf: 1,
    description: 'Only projects of this team.',
  }),
);

export const listProjectsQuery = t.Object({
  q: projectSearch,
  sort: projectSort,
  teamId: projectTeamId,
  permissions: t.Optional(
    t.String({
      description:
        "'true' adds your permission matrix to each project, which makes a long list. " +
        'get_project gives the matrix of one project.',
    }),
  ),
});

export const searchProjectsQuery = t.Object({
  q: projectSearch,
  sort: projectSort,
  teamId: projectTeamId,
  workspaceId: t.Optional(
    t.Numeric({
      minimum: 1,
      multipleOf: 1,
      description: 'Limit results to projects of this workspace.',
    }),
  ),
  ids: t.Optional(
    t.String({
      pattern: '^[1-9][0-9]{0,8}(,[1-9][0-9]{0,8}){0,49}$',
      description: 'Comma-separated project ids, up to 50, to limit results to.',
    }),
  ),
  favorite: t.Optional(
    t.String({ pattern: '^(true|false)$', description: 'Only the projects you starred, or not.' }),
  ),
  hidden: t.Optional(
    t.String({ pattern: '^(true|false)$', description: 'Only the projects you hid, or not.' }),
  ),
  ...pageQueryFields,
});

// A project DTO (ProjectRow from the service).
export const ProjectResponse = t.Object({
  id: t.Number(),
  teamId: t.Number(),
  teamName: t.String(),
  teamImage: t.Nullable(t.String()),
  teamRef: t.String({ description: "The team's slug, or its id while it has none." }),
  workspaceSlug: t.String({ description: "The workspace's slug: web URLs start with it." }),
  key: t.String(),
  ref: t.String({
    description: "'<teamRef>.<key>': how routes containing {projectKey} name this project.",
  }),
  name: t.String(),
  description: t.String(),
  mcpEnabled: t.Boolean(),
  teamMcpEnabled: t.Boolean(),
  teamCycles: t.Boolean({
    description:
      'Whether its team plans in team cycles: the project plans into those and has none of ' +
      'its own.',
  }),
  // The optional sections, toggled in Settings -> General. All on by default; a
  // disabled section is hidden in the web app and its rows are kept.
  initiativesEnabled: t.Boolean(),
  dashboardsEnabled: t.Boolean(),
  documentsEnabled: t.Boolean(),
  notesEnabled: t.Boolean(),
  cyclesEnabled: t.Boolean(),
  subtasksEnabled: t.Boolean(),
  checklistsEnabled: t.Boolean(),
  issueStatsEnabled: t.Boolean(),
  pointsEstimateEnabled: t.Boolean(),
  timeEstimateEnabled: t.Boolean(),
  timeLoggingEnabled: t.Boolean(),
  dailyLogLimitMinutes: t.Nullable(t.Integer()),
  requireClosedChecklists: t.Boolean(),
  availableFeatures: t.Array(t.UnionEnum([...PROJECT_FEATURES])),
  archivedAt: t.Nullable(
    t.String({ description: 'When the project was archived, or null while it is active.' }),
  ),
  createdAt: t.String(),
});

// A project in the caller's list (ProjectListItem): ProjectRow plus the caller's
// own role in it, and the caller's permission matrix when requested with
// ?permissions=true.
const ProjectListItemResponse = t.Composite([
  ProjectResponse,
  t.Object({
    role: t.Union([t.Literal('owner'), t.Literal('member')]),
    via: AccessViaSchema,
    lastActivityAt: t.Nullable(
      t.String({
        description: 'Newest readable work-item activity or comment timestamp, or null.',
      }),
    ),
    isFavorite: t.Boolean({ description: 'Whether you starred this project.' }),
    isHidden: t.Boolean({
      description: 'Whether you hid this project in your navigation. Does not restrict access.',
    }),
    canReadWorkItems: t.Boolean({ description: 'Whether you may read its work items.' }),
    permissions: t.Optional(PermissionMatrixSchema),
  }),
]);

export const ProjectListResponse = t.Array(ProjectListItemResponse);

// The compact MCP row of the project list: enough to pick a project and name it to another
// tool. permissions is in a row only when the call asked for it.
export const projectListCompact = [
  'id',
  'key',
  'ref',
  'name',
  'description',
  'teamId',
  'teamName',
  'role',
  'lastActivityAt',
  'isFavorite',
  'isHidden',
  'archivedAt',
  'permissions',
] as const satisfies readonly (keyof Static<typeof ProjectListItemResponse>)[];

export const ProjectSearchPageResponse = pageResponse(ProjectListItemResponse);

// An assignable candidate (AssigneeCandidate from members/service): a project
// member or an AI agent's bot user.
const AssigneeCandidateResponse = t.Object({
  userId: t.String(),
  name: t.String(),
  email: t.String(),
  username: t.Nullable(t.String()),
  image: t.Nullable(t.String()),
  kind: t.Union([t.Literal('member'), t.Literal('agent')]),
  agentKind: t.Nullable(t.Union([t.Literal('external'), t.Literal('internal')])),
  restrictedToUserId: t.Nullable(t.String()),
  respondsToMention: t.Nullable(t.Boolean()),
  canReadWorkItems: t.Boolean(),
  // False for a deactivated account: it holds the issues it had, but is not offered
  // for new assignments and the API refuses it as a new assignee.
  canAssign: t.Boolean(),
});

// The caller's own role in a project (from MemberContext in members/service). The
// resolved permission matrix is a sibling `permissions` key on the board payload.
export const ViewerResponse = t.Object({
  role: t.Union([t.Literal('owner'), t.Literal('member')]),
  // The caller's standing in the team that owns the project, null when they are not
  // a member of it. An owner or manager of the team governs the project's settings
  // alongside the project's own owner; 'agent' is a bot user reading its own board,
  // which governs nothing.
  teamRole: t.Nullable(
    t.Union([t.Literal('owner'), t.Literal('manager'), t.Literal('member'), t.Literal('agent')]),
  ),
  // 'workspace' when the caller is not a member of the project and reaches it through
  // their role in the workspace that holds it.
  via: AccessViaSchema,
});

// The project board scaffold (GET /projects/:projectKey): the project plus its
// columns, issue types, labels, label groups, assignable users, custom fields,
// issue templates, and the caller's own effective access. The issues themselves come from
// GET /projects/:projectKey/issues/board.
export const ProjectBoardResponse = t.Object({
  project: ProjectResponse,
  columns: t.Array(ColumnResponse),
  issueTypes: t.Array(IssueTypeResponse),
  labels: t.Array(LabelResponse),
  labelGroups: t.Array(LabelGroupResponse),
  assignees: t.Array(AssigneeCandidateResponse),
  customFields: t.Array(CustomFieldResponse),
  issueTemplates: t.Array(IssueTemplateResponse),
  viewer: ViewerResponse,
  // The caller's resolved permission matrix (owners get every flag).
  permissions: PermissionMatrixSchema,
  sharingEnabled: t.Boolean({
    description:
      'Whether this project may have public links. Off, its links are closed and a new one ' +
      'is refused.',
  }),
});

export const projectIdsQuery = t.Object({
  ids: t.String({ pattern: '^\\d+(,\\d+)*$', description: 'Comma-separated project ids.' }),
});

// Either list, not both.
export const projectWorkItemsQuery = t.Object({
  ids: t.Optional(
    t.String({
      pattern: '^\\d+(,\\d+)*$',
      description: "Comma-separated ids of a board's projects.",
    }),
  ),
  section: t.Optional(
    t.Literal('dashboards', {
      description: 'With `ids`: keep the projects whose dashboards the caller reads.',
    }),
  ),
  refs: t.Optional(
    t.String({
      minLength: 1,
      description: 'Comma-separated project refs (`<team>.<KEY>`) of projects opened by address.',
    }),
  ),
});

export const ProjectWorkItemsResponse = t.Array(
  t.Object({
    ...ProjectBoardResponse.properties,
    issues: BoardResponse.properties.issues,
    boardRev: t.Optional(BoardResponse.properties.boardRev),
    plannedCycles: CycleOptionListResponse,
  }),
);

// Which optional sections the project shows (ProjectFeatures from the service).
export const FeaturesResponse = t.Object({
  initiatives: t.Boolean(),
  dashboards: t.Boolean(),
  documents: t.Boolean(),
  notes: t.Boolean({ description: 'Freeform canvases of sticky notes.' }),
  cycles: t.Boolean(),
  subtasks: t.Boolean(),
  checklists: t.Boolean(),
  issueStats: t.Boolean({ description: 'How long an issue spent in each state.' }),
});

// The project's settings: MCP reachability and the enabled sections. Reachability is
// read-only here — both flags behind it are set from the team's MCP settings.
export const ProjectSettingsResponse = t.Object({
  mcpEnabled: t.Boolean({ description: "Whether the team's MCP reach covers this project." }),
  teamMcpEnabled: t.Boolean({ description: 'Whether the team is reachable over MCP at all.' }),
  features: FeaturesResponse,
});

export const updateProjectSettingsBody = t.Object({
  features: t.Partial(FeaturesResponse, { minProperties: 1 }),
});

// Ten years, well inside the range make_interval and a timestamp can hold.
export const MAX_AUTO_ARCHIVE_DAYS = 3650;

// Auto-archive thresholds (AutoArchiveSettings from the service): days of inactivity
// in a completed/canceled column before the worker archives an issue; null = off.
export const AutoArchiveResponse = t.Object({
  completedDays: t.Nullable(t.Number()),
  canceledDays: t.Nullable(t.Number()),
});

// The upper bound keeps the value inside what an interval can carry: the worker
// subtracts it from now() for every project in one statement, so a day count large
// enough to overflow a timestamp fails that statement for the whole instance.
export const updateAutoArchiveBody = t.Object({
  completedDays: t.Nullable(t.Integer({ minimum: 1, maximum: MAX_AUTO_ARCHIVE_DAYS })),
  canceledDays: t.Nullable(t.Integer({ minimum: 1, maximum: MAX_AUTO_ARCHIVE_DAYS })),
});

// The estimate kinds the project's issues carry and whether its members log time
// (EstimateSettings from the service). Sent together, the same as the automations
// below.
export const EstimatesResponse = t.Object({
  points: t.Boolean(),
  time: t.Boolean(),
  logging: t.Boolean(),
  dailyLimitMinutes: t.Nullable(t.Integer()),
});

// In half hours, which is what the settings field takes.
export const dailyLogLimit = t.Nullable(
  t.Integer({
    minimum: 30,
    maximum: 24 * 60,
    multipleOf: 30,
    description: 'The most minutes one person may log on one issue in a day, or null for no limit.',
  }),
);

export const updateEstimatesBody = t.Object({
  ...EstimatesResponse.properties,
  dailyLimitMinutes: t.Optional(dailyLogLimit),
});

export const ChecklistSettingsResponse = t.Object({ requireClosedChecklists: t.Boolean() });

export const updateChecklistSettingsBody = ChecklistSettingsResponse;

// The subtask automations (SubtaskAutomationSettings from the service).
export const SubtaskAutomationResponse = t.Object({
  completeParent: t.Boolean(),
  closeSubtasks: t.Boolean(),
});

export const updateSubtaskAutomationBody = SubtaskAutomationResponse;
