import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { entityGuard } from '#shared/guards';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { publicIdParams } from '#modules/attachments/model';
import { getAttachmentByPublicId } from '#modules/attachments/service';
import { getIssueProjectId } from '#modules/issues/service';
import {
  OnlyOfficeCallbackResponse,
  OnlyOfficeSessionBody,
  OnlyOfficeSessionResponse,
} from './model';
import { createAttachmentOnlyOfficeSession, handleAttachmentOnlyOfficeCallback } from './service';

// Authenticated session minting for issue attachments. The save callback is mounted
// on the app root (no session): Document Server posts there with a JWT.

export const onlyOfficeRoutes = new Elysia({
  name: 'onlyoffice',
  detail: { tags: ['OnlyOffice'] },
})
  .use(authContext)
  .macro({
    attachment: entityGuard('work_items', 'Attachment not found', async (p) => {
      const existing = await getAttachmentByPublicId(p.publicId);
      if (!existing) return null;
      return getIssueProjectId(existing.issueId);
    }),
  })

  .post(
    '/attachments/:publicId/onlyoffice',
    async ({ params, body, user }) => {
      const account = requireUser(user);
      return createAttachmentOnlyOfficeSession({
        publicId: params.publicId,
        userId: account.id,
        userName: account.email?.trim() || account.id,
        mode: body.mode ?? 'edit',
        lang: body.lang,
      });
    },
    {
      params: publicIdParams,
      body: OnlyOfficeSessionBody,
      // Edit rights open the editor; view mode still uses this path (same mint).
      attachment: 'edit',
      response: { 200: OnlyOfficeSessionResponse, ...commonErrors, ...errors(400) },
      detail: {
        summary: 'Open an attachment in OnlyOffice',
        description:
          'Returns a Document Server config (JWT included) so the browser can open the file for editing or viewing.',
      },
    },
  );

// No session; JWT on the request is the auth (Document Server posts after a save).
export const onlyOfficeCallbackRoutes = new Elysia({
  name: 'onlyoffice-callback',
  detail: { tags: ['OnlyOffice'] },
})
  .post(
    '/onlyoffice/callback/attachments/:publicId',
    async ({ params, request, body }) => {
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new HttpError(400, 'Invalid callback body');
      }
      return handleAttachmentOnlyOfficeCallback(
        params.publicId,
        request,
        body as Record<string, unknown>,
      );
    },
    {
      body: t.Record(t.String(), t.Any()),
      params: t.Object({ publicId: t.String({ format: 'uuid' }) }),
      response: { 200: OnlyOfficeCallbackResponse, ...errors(400), ...accessErrors },
      detail: {
        summary: 'OnlyOffice save callback for an attachment',
        description:
          'Document Server posts here when an edited attachment is ready to store. Authenticated by JWT.',
      },
    },
  );
