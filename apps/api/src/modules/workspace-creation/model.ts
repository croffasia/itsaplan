import { t } from 'elysia';

export const createWorkspaceBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 60 }),
});
