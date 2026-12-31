import { Elysia } from 'elysia';
import { localeFromAcceptLanguage } from '@repo/mailer';
import { getProjectAccess, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { HttpError } from '#shared/lib';
import { errors } from '#shared/responses';
import { adoptOwnerTimezone } from '#modules/cycles/timezone';
import { seesWorkspace } from '#modules/workspaces/service';
import { PreferencePatch, PreferenceResponse } from './model';
import { getPreferences, isValidTimezone, updatePreferences } from './service';

// The session user's own interface preferences: timezone, language, theme, how a clicked issue
// opens, which section the app root lands on, whether the AI chat starts open, where an
// agent run opens, how an issue's status stats section starts out, whether they are
// subscribed to the issues, pages and initiatives they touch, and the project they were in
// last. Every route is self-scoped to the session user, so no project guard applies — a user
// only ever reads or writes their own row. Not MCP tools: an agent has no business
// changing a person's UI settings.
export const userPreferenceRoutes = new Elysia({
  name: 'user-preferences',
  detail: { tags: ['Settings'] },
})
  .use(authContext)

  .get(
    '/account/preferences',
    ({ user, request }) =>
      getPreferences(
        requireUser(user).id,
        localeFromAcceptLanguage(request.headers.get('accept-language')),
      ),
    {
      response: { 200: PreferenceResponse, ...errors(401) },
      detail: {
        summary: 'Get account preferences',
        description:
          "Get the current user's interface preferences. Returns browser-localized defaults when none were saved.",
      },
    },
  )

  .patch(
    '/account/preferences',
    async ({ user, body, request }) => {
      const current = requireUser(user);
      if (body.timezone !== undefined && !isValidTimezone(body.timezone)) {
        throw new HttpError(400, 'Unknown timezone');
      }
      if (body.lastProjectId != null && !(await getProjectAccess(body.lastProjectId, current.id))) {
        throw new HttpError(403, 'You do not have access to this project');
      }
      if (
        body.lastWorkspaceId != null &&
        !(await seesWorkspace(body.lastWorkspaceId, current.id))
      ) {
        throw new HttpError(403, 'You do not have access to this workspace');
      }
      const saved = await updatePreferences(
        current.id,
        body,
        localeFromAcceptLanguage(request.headers.get('accept-language')),
      );
      if (body.timezone !== undefined) await adoptOwnerTimezone(current.id, body.timezone);
      return saved;
    },
    {
      body: PreferencePatch,
      response: { 200: PreferenceResponse, ...errors(400, 401, 403) },
      detail: {
        summary: 'Update account preferences',
        description:
          "Update the current user's interface preferences. Omitted fields keep their current value.",
      },
    },
  );
