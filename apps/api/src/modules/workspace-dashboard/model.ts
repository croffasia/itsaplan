import { t } from 'elysia';

const dayCounts = t.Array(t.Object({ day: t.String(), count: t.Number() }), {
  description: 'One entry per day of the window, oldest first.',
});

export const WorkspaceDashboardResponse = t.Object({
  summary: t.Object({
    teams: t.Number(),
    projects: t.Number({ description: 'Projects that are not archived.' }),
    people: t.Number({ description: 'Distinct people across its teams, agents left out.' }),
    agents: t.Number(),
    openIssues: t.Number({ description: 'Issues outside a completed or canceled column.' }),
    storageBytes: t.Number(),
  }),
  agents: t.Object({
    runs: t.Number(),
    failed: t.Number(),
    days: dayCounts,
    top: t.Array(
      t.Object({ id: t.Number(), name: t.String(), teamName: t.String(), runs: t.Number() }),
    ),
  }),
  schedules: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
      agentName: t.String(),
      projectKey: t.String(),
      nextRunAt: t.Nullable(t.String()),
    }),
    { description: 'The active timed schedules that fire next.' },
  ),
  time: t.Object({
    minutes: t.Number(),
    people: t.Number(),
    days: dayCounts,
    top: t.Array(t.Object({ userId: t.String(), name: t.String(), minutes: t.Number() })),
  }),
  flow: t.Object({
    created: t.Number(),
    closed: t.Number({ description: 'Issues that entered a completed column.' }),
  }),
  projects: t.Array(
    t.Object({
      id: t.Number(),
      key: t.String(),
      name: t.String(),
      teamName: t.String(),
      changes: t.Number(),
    }),
  ),
  teams: t.Array(t.Object({ id: t.Number(), name: t.String(), changes: t.Number() })),
});
