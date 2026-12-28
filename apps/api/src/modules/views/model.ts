import { t } from 'elysia';
import { orderedIdsField } from '#shared/reorder';

export const viewParams = t.Object({ viewId: t.Numeric() });

export const createViewBody = t.Object({
  name: t.String({ minLength: 1 }),
  icon: t.Optional(t.Nullable(t.String())),
  filters: t.Optional(t.Any()),
  display: t.Optional(t.Any()),
  isPrivate: t.Optional(
    t.Boolean({
      description:
        'Visible only to you, not even to project owners. Any ' +
        'member who can read views can create one. Default false.',
    }),
  ),
});

// Privacy is not updated: a private view is added to the project by publishing it, and a
// project's view never turns private.
export const updateViewBody = t.Partial(t.Omit(createViewBody, ['isPrivate']));

export const reorderViewsBody = t.Object({
  orderedIds: orderedIdsField,
});

export const ViewResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  name: t.String(),
  icon: t.Nullable(t.String()),
  filters: t.Any(),
  display: t.Any(),
  position: t.Number(),
  shareToken: t.Nullable(t.String()),
  shareExtended: t.Boolean(),
  shareExpiresAt: t.Nullable(t.String()),
  isPrivate: t.Boolean(),
  favorite: t.Boolean(),
  // Whether the caller hid it from their own tab row.
  hidden: t.Boolean(),
  createdAt: t.String(),
});
