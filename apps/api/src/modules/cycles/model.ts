import { t, type TSchema } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { isoDate } from '#shared/schemas';

const IsoDate = isoDate();

export const cycleParams = t.Object({ cycleId: t.Numeric() });

export const workspaceCyclesParams = t.Object({ workspaceId: t.Numeric() });

export const listCyclesQuery = t.Object({
  status: t.Optional(
    t.Literal('planned', {
      description: 'Only cycles that have not finished: active and upcoming.',
    }),
  ),
});

export const completedCyclesQuery = t.Object(pageQueryFields);

const homeQueryFields = {
  ids: t.Optional(
    t.String({
      description:
        'Comma-separated project ids. Narrows the list to their cycles and the cycles of ' +
        'their teams, counting their issues alone.',
    }),
  ),
};

export const listHomeCyclesQuery = t.Object({ ...listCyclesQuery.properties, ...homeQueryFields });

export const homeActiveCyclesQuery = t.Object(homeQueryFields);

export const completedHomeCyclesQuery = t.Object({ ...pageQueryFields, ...homeQueryFields });

export const cycleGroupsQuery = t.Object({
  key: t.Optional(
    t.Union([t.Literal('active'), t.Literal('upcoming'), t.Literal('completed')], {
      description: 'Reads this group alone, to load more of it.',
    }),
  ),
  ...pageQueryFields,
});

export const homeCycleGroupsQuery = t.Object({
  ...cycleGroupsQuery.properties,
  ...homeQueryFields,
});

// CycleRow from the service. status follows from the dates against today in its timezone
// (upcoming / active / completed), unless completedAt marks the cycle as finished early;
// progress is derived issue counts.
export const CycleResponse = t.Object({
  id: t.Number(),
  projectId: t.Nullable(t.Number({ description: 'The project of a project cycle.' })),
  teamId: t.Nullable(
    t.Number({ description: 'The team of a team cycle, which takes issues of its projects.' }),
  ),
  name: t.String(),
  goal: t.String(),
  startDate: t.String(),
  endDate: t.String(),
  timezone: t.String({
    description: "The cycle starts and ends at midnight here: its team's timezone.",
  }),
  completedAt: t.Nullable(t.String()),
  status: t.String(),
  createdAt: t.String(),
  updatedAt: t.String(),
  progress: t.Object({
    completed: t.Number(),
    canceled: t.Number(),
    total: t.Number(),
    hidden: t.Number({
      description:
        'Issues of a team cycle in projects you do not read cycles in, left out of the counts.',
    }),
  }),
});

const overCapacity = t.Object({
  overCapacity: t.Boolean({
    description:
      'An upcoming cycle holding more than its last finished cycles completed on average.',
  }),
});

export const CycleListResponse = t.Array(t.Composite([CycleResponse, overCapacity]));

const OwnedCycleResponse = t.Composite([
  CycleResponse,
  t.Object({
    teamName: t.String(),
    teamRef: t.String({ description: "The team's slug, or its id while it has none." }),
    projectRef: t.Nullable(t.String({ description: 'Null for a team cycle.' })),
    projectKey: t.Nullable(t.String()),
    projectName: t.Nullable(t.String()),
  }),
]);

export const CrossProjectCycleListResponse = t.Array(OwnedCycleResponse);

export const HomeCycleListResponse = t.Array(t.Composite([OwnedCycleResponse, overCapacity]));

export const CyclePageResponse = pageResponse(CycleResponse);

export const OwnedCyclePageResponse = pageResponse(OwnedCycleResponse);

const groupList = <T extends TSchema>(item: T) =>
  t.Array(
    t.Object({
      key: t.String({
        description:
          'The status the group holds: active (soonest end first), upcoming (soonest start ' +
          'first) or completed (latest first).',
      }),
      items: t.Array(
        t.Composite([
          item,
          overCapacity,
          t.Object({
            movedOn: t.Number({
              description: 'Issues of a finished cycle moved on to another cycle; 0 otherwise.',
            }),
          }),
        ]),
      ),
      total: t.Number({ description: 'Every cycle of the group.' }),
    }),
  );

export const CycleGroupListResponse = groupList(CycleResponse);

export const OwnedCycleGroupListResponse = groupList(OwnedCycleResponse);

// The teams of the workspace running team cycles where you take each action, by id.
export const CyclePermissionsResponse = t.Object({
  createTeams: t.Array(t.Number()),
  editTeams: t.Array(t.Number()),
  deleteTeams: t.Array(t.Number()),
  createProjects: t.Array(t.Number(), {
    description: 'Projects running their own cycles where you may create one.',
  }),
  editProjects: t.Array(t.Number(), {
    description: 'Projects running their own cycles whose cycles you may edit.',
  }),
  deleteProjects: t.Array(t.Number(), {
    description: 'Projects running their own cycles whose cycles you may delete.',
  }),
});

export const CycleModeResponse = t.Object({
  teamCycles: t.Boolean(),
  finishing: t.Number({ description: 'Running cycles that a switch finishes now.' }),
  deleting: t.Number({ description: 'Upcoming cycles that a switch deletes.' }),
  moving: t.Number({
    description:
      'Open issues of the running cycles. Switching on moves them into the first team ' +
      'cycle; switching off takes them off any cycle.',
  }),
});

export const CycleOptionListResponse = t.Array(
  t.Object({ id: t.Number(), name: t.String(), status: t.String() }),
);

export const createCycleBody = t.Object({
  name: t.String({ minLength: 1 }),
  goal: t.Optional(t.String({ description: 'What the team commits to in this cycle.' })),
  startDate: IsoDate,
  endDate: IsoDate,
});

export const updateCycleBody = t.Partial(createCycleBody);

export const cycleModeBody = t.Object({
  teamCycles: t.Boolean({
    description:
      'On: the team plans in team cycles, which take issues of any of its projects, and ' +
      'firstCycle is required. Off: each project keeps cycles of its own.',
  }),
  firstCycle: t.Optional(createCycleBody),
});

export const teamTimezoneBody = t.Object({
  timezone: t.String({
    minLength: 1,
    maxLength: 64,
    description: "An IANA timezone name, for example 'Europe/Berlin'.",
  }),
});

export const TeamTimezoneResponse = t.Object({ timezone: t.String() });

export const transferCycleBody = t.Object({
  targetCycleId: t.Nullable(
    t.Integer({
      description: 'Cycle for the unfinished issues, or null for no cycle.',
    }),
  ),
});

export const TransferCycleResponse = t.Object({ moved: t.Number() });

// The cycle that was started, with how many issues came over from the one that was
// finished to start it.
export const StartNextCycleResponse = t.Object({ cycle: CycleResponse, moved: t.Number() });

export const CycleModeSwitchResponse = t.Object({
  teamCycles: t.Boolean(),
  cycle: t.Nullable(CycleResponse),
  moved: t.Number(),
});

export const Count = t.Object({ issues: t.Number(), points: t.Number() });

const CycleReportIssue = t.Object({
  id: t.Number(),
  projectKey: t.String(),
  sequenceNumber: t.Number(),
  title: t.String(),
  stateType: t.Nullable(t.String()),
  columnId: t.Nullable(t.Number()),
  points: t.Nullable(t.Number()),
  enteredAt: t.String(),
});

export const ColumnTimes = t.Object({
  cycleTimeDays: t.Nullable(
    t.Number({
      description:
        "Average days from an issue's first entry into a started column, after it was last " +
        'reopened, to the start of its last run in completed columns. Null when no completed ' +
        'issue went through a started column.',
    }),
  ),
  columns: t.Array(
    t.Object({
      columnId: t.Integer(),
      name: t.String(),
      days: t.Number({
        description: 'Average days per measured issue in this column within its cycle time.',
      }),
    }),
    { description: "The project's started columns in board order." },
  ),
});

const CycleDays = t.Array(
  t.Object({ date: t.String(), scope: Count, started: Count, completed: Count }),
);

const CycleSummary = t.Object({
  scope: Count,
  planned: Count,
  added: Count,
  started: Count,
  completed: Count,
  movedOn: Count,
});

export const CycleReportResponse = t.Object({
  cycleId: t.Number(),
  days: CycleDays,
  summary: CycleSummary,
  addedIssues: t.Array(CycleReportIssue),
  movedIssues: t.Array(
    t.Composite([
      CycleReportIssue,
      t.Object({ toCycle: t.Object({ id: t.Number(), name: t.String() }) }),
    ]),
  ),
  people: t.Array(t.Object({ userId: t.Nullable(t.String()), total: Count, completed: Count })),
  labels: t.Array(t.Object({ labelId: t.Number(), total: Count, completed: Count })),
  timeInColumns: ColumnTimes,
  waiting: t.Array(
    t.Object({
      id: t.Integer(),
      projectKey: t.String(),
      sequenceNumber: t.Integer(),
      title: t.String(),
      columnId: t.Integer(),
      columnName: t.String(),
      days: t.Number({ description: 'Days in the column so far.' }),
    }),
    {
      description:
        'Up to 5 open issues longest in a started column now. Empty unless the cycle is active.',
    },
  ),
  workload: t.Array(
    t.Object({
      userId: t.Nullable(t.String({ description: 'The assignee, null for no assignee.' })),
      points: t.Number(),
      estimateMinutes: t.Integer(),
      usualPoints: t.Nullable(t.Number()),
      usualEstimateMinutes: t.Nullable(t.Number()),
    }),
    {
      description:
        'Story points and estimate minutes per assignee, with what they completed on average ' +
        'in the last 3 finished cycles in which they had issues. The usual values are null ' +
        'when there was none.',
    },
  ),
  logged: t.Object({
    people: t.Array(
      t.Object({
        userId: t.Nullable(t.String({ description: 'The assignee, null for no assignee.' })),
        loggedMinutes: t.Integer({
          description: 'Minutes logged during the cycle on their issues, by anyone.',
        }),
        estimateMinutes: t.Integer({ description: 'The estimate of the same issues.' }),
      }),
      { description: 'Per assignee of the issues.' },
    ),
    total: t.Object({ loggedMinutes: t.Integer(), estimateMinutes: t.Integer() }),
  }),
});

export const velocityQuery = t.Object({
  count: t.Optional(t.Integer({ minimum: 1, maximum: 24, description: '1-24. Default 7.' })),
});

export const homeVelocityQuery = t.Object({
  count: t.Optional(t.Integer({ minimum: 1, maximum: 24, description: '1-24. Default 6.' })),
  ...homeQueryFields,
});

const Measure = t.Object({ issues: t.Number(), points: t.Number(), minutes: t.Number() });

export const CycleCapacityResponse = t.Object({
  cycles: t.Integer({
    description: 'How many finished cycles before this one the usual is read over, up to 3.',
  }),
  planned: Measure,
  usual: t.Nullable(Measure),
  people: t.Array(
    t.Object({
      userId: t.Nullable(t.String({ description: 'The assignee, null for no assignee.' })),
      planned: Measure,
      usual: t.Nullable(Measure),
    }),
  ),
});

export const ActiveCycleListResponse = t.Array(
  t.Composite([OwnedCycleResponse, t.Object({ summary: CycleSummary, days: CycleDays })]),
);

export const ActiveLoadResponse = t.Omit(CycleCapacityResponse, ['cycles']);

const VelocityCycles = t.Array(
  t.Object({
    id: t.Number(),
    name: t.String(),
    startDate: t.String(),
    endDate: t.String(),
    completedAt: t.Nullable(t.String()),
    timezone: t.String(),
    planned: Count,
    added: Count,
    completed: Count,
    completedPlanned: Count,
    movedOn: Count,
  }),
);

export const CycleVelocityResponse = t.Object({ cycles: VelocityCycles });

export const HomeVelocityResponse = t.Object({
  owners: t.Array(
    t.Object({
      projectId: t.Nullable(t.Number({ description: 'The project of its own cycles.' })),
      teamId: t.Nullable(t.Number({ description: 'The team of team cycles.' })),
      teamName: t.String(),
      teamRef: t.String(),
      projectRef: t.Nullable(t.String()),
      projectKey: t.Nullable(t.String()),
      projectName: t.Nullable(t.String()),
      cycles: VelocityCycles,
    }),
  ),
});
