import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { isoDate } from '#shared/schemas';

const IsoDate = isoDate();

export const cycleParams = t.Object({ cycleId: t.Numeric() });

export const listCyclesQuery = t.Object({
  status: t.Optional(
    t.Literal('planned', {
      description: 'Only cycles that have not finished: active and upcoming.',
    }),
  ),
});

export const completedCyclesQuery = t.Object(pageQueryFields);

// CycleRow from the service. status follows from the dates against today (upcoming /
// active / completed), unless completedAt marks the cycle as finished early; progress
// is derived issue counts.
export const CycleResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  name: t.String(),
  goal: t.String(),
  startDate: t.String(),
  endDate: t.String(),
  completedAt: t.Nullable(t.String()),
  status: t.String(),
  createdAt: t.String(),
  updatedAt: t.String(),
  progress: t.Object({ completed: t.Number(), canceled: t.Number(), total: t.Number() }),
});

export const CycleListResponse = t.Array(CycleResponse);

export const CrossProjectCycleListResponse = t.Array(
  t.Composite([
    CycleResponse,
    t.Object({
      projectRef: t.String(),
      projectKey: t.String(),
      projectName: t.String(),
      teamName: t.String(),
    }),
  ]),
);

export const CyclePageResponse = pageResponse(CycleResponse);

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

export const Count = t.Object({ issues: t.Number(), points: t.Number() });

const CycleReportIssue = t.Object({
  id: t.Number(),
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

export const CycleReportResponse = t.Object({
  cycleId: t.Number(),
  days: t.Array(t.Object({ date: t.String(), scope: Count, started: Count, completed: Count })),
  summary: t.Object({
    scope: Count,
    planned: Count,
    added: Count,
    started: Count,
    completed: Count,
    movedOn: Count,
  }),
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
        'Story points and estimate minutes per assignee, with the average over those of the ' +
        'last 3 finished cycles in which the assignee had issues. The usual values are null ' +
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

export const CycleVelocityResponse = t.Object({
  cycles: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
      startDate: t.String(),
      endDate: t.String(),
      planned: Count,
      added: Count,
      completed: Count,
      movedOn: Count,
    }),
  ),
});
