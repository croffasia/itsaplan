import { t } from 'elysia';

export const homeDashboardParams = t.Object({ dashboardId: t.Numeric() });

// The layout is the UI's, as on a project's dashboard.
export const createHomeDashboardBody = t.Object({
  name: t.String({ minLength: 1 }),
  layout: t.Optional(t.Array(t.Unknown())),
  teamIds: t.Array(t.Integer(), {
    description: 'Teams whose projects the dashboard counts, the ones created later too.',
  }),
  projectIds: t.Array(t.Integer(), { description: 'Projects the dashboard counts one by one.' }),
  isPrivate: t.Optional(
    t.Boolean({
      description:
        'Seen only by you. Sharing a dashboard, or making a shared one private, takes an owner ' +
        'or admin of the workspace; a dashboard made private becomes theirs. Default false.',
    }),
  ),
});

export const updateHomeDashboardBody = t.Partial(createHomeDashboardBody);

export const HomeDashboardResponse = t.Object({
  id: t.Number(),
  workspaceId: t.Number(),
  name: t.String(),
  layout: t.Any(),
  isPrivate: t.Boolean(),
  teamIds: t.Array(t.Number()),
  projectIds: t.Array(t.Number()),
  createdAt: t.String(),
});
