import type { SQL } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { getStorageSettings } from '@repo/db';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { assertMcpAllowed, assertReachable, entityGuard } from '#shared/guards';
import { assertInitiativeAction } from '#modules/initiatives/access';
import { assertPermission, requireUser, type AuthUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { isMcpRequest } from '#shared/mcp-request';
import { inLockedWorkspace } from '#shared/workspace-locks';
import { mcpImageTool, mcpTool } from '#mcp/generate';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  isInternalWork,
  readsInternalComments,
  shownEntries,
} from '#modules/issues/internal-comments';
import { getIssueProjectId } from '#modules/issues/service';
import { viewFile } from '#modules/chat-attachments/service';
import {
  getInitiativeAttachment,
  getInitiativeAttachmentOwner,
} from '#modules/initiatives/attachments';
import {
  AttachmentResponse,
  AttachmentUploadUrlResponse,
  createAttachmentUploadBody,
  importAttachmentBody,
  IssueAttachmentListResponse,
  issueParams,
  publicIdParams,
  rawAttachmentQuery,
  uploadAttachmentBody,
  uploadIssueAttachmentBody,
  viewAttachmentQuery,
  ViewAttachmentsResponse,
} from './model';
import {
  createAttachment,
  listAttachments,
  getAttachmentByPublicId,
  replaceAttachmentContent,
  deleteAttachmentByPublicId,
  commentEmbedCounts,
  hideAttachment,
  removeAttachmentEmbeds,
  type AttachmentRow,
} from './service';
import {
  assertAttachmentUploadAllowed,
  attachmentObjectKey,
  attachmentObjectResponse,
  deleteAttachmentObject,
  readImportedFile,
  safeAttachmentFilename,
  storeAttachmentObject,
  viewAttachments,
  VIEWABLE_IMAGES,
} from './storage';
import { inferAttachmentContentType, mintAttachmentUpload } from './uploads';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// Public shape returned to the UI: never exposes the internal serial id or the
// object key.
function attachmentDto(a: Omit<AttachmentRow, 'id' | 'issueId' | 'internal'>) {
  return {
    id: a.publicId,
    filename: a.filename,
    contentType: a.contentType,
    sizeBytes: a.sizeBytes,
    createdAt: a.createdAt,
    url: `/attachments/${a.publicId}/raw`,
  };
}

// Whether an uploaded file is internal. One an agent adds in a run of an internal comment is, unless
// the agent says otherwise: a text for everyone that embeds it opens it anyway.
async function storedInternally(
  projectId: number,
  user: AuthUser | null,
  asked: boolean | undefined,
): Promise<boolean> {
  const internal = asked ?? (await isInternalWork());
  if (internal) await assertPermission(projectId, user, 'internal_comments', 'create');
  return internal;
}

// The attachment for a caller, who is told nothing of an internal one they may not see.
async function visibleAttachment(publicId: string, user: AuthUser | null | undefined) {
  const row = await getAttachmentByPublicId(publicId);
  if (!row) return null;
  const projectId = await getIssueProjectId(row.issueId);
  if (projectId == null) return null;
  if (row.internal && !(await readsInternalComments(projectId, user))) return null;
  return { row, projectId };
}

export const attachmentRoutes = new Elysia({
  name: 'attachments',
  detail: { tags: ['Attachments'] },
})
  .use(authContext)
  // Guards for the attachment routes, keyed by how they address the work item:
  // `workItem` and `issueAttachment` for /issues/:issueId/attachments, `attachment` for
  // /attachments/:publicId. Whoever reads the issue reads its files.
  .macro({
    workItem: entityGuard('work_items', 'Issue not found', (p) =>
      getIssueProjectId(Number(p.issueId)),
    ),
    issueAttachment: entityGuard('attachments', 'Issue not found', (p) =>
      getIssueProjectId(Number(p.issueId)),
    ),
    attachment: entityGuard(
      'attachments',
      'Attachment not found',
      async (p, user) => (await visibleAttachment(p.publicId, user))?.projectId ?? null,
    ),
    // For /attachments/view, which takes the attachment of an issue or an initiative:
    // the checks entityGuard makes, for whichever of the two it is.
    viewableAttachment: {
      async resolve({ query, user, request }) {
        const id = String(query.attachment ?? '').match(UUID)?.[0];
        if (!id) throw new HttpError(404, 'Attachment not found');
        const found = await visibleAttachment(id, user);
        if (found) {
          await assertPermission(found.projectId, user, 'work_items', 'read');
          await assertMcpAllowed(found.projectId, request.headers);
          return { viewed: { row: found.row, dto: attachmentDto(found.row) } };
        }
        const row = await getInitiativeAttachment(id);
        const owner = await getInitiativeAttachmentOwner(id);
        if (!row || !owner) throw new HttpError(404, 'Attachment not found');
        await assertInitiativeAction(owner, user, 'read', request, 'Attachment not found');
        const dto = { ...attachmentDto(row), url: `/initiative-attachments/${id}/raw` };
        return { viewed: { row, dto } };
      },
    },
  })
  .get(
    '/issues/:issueId/attachments',
    async ({ params, projectId, user }) => {
      const readsInternal = await readsInternalComments(projectId, user);
      const rows = await listAttachments(params.issueId, readsInternal);
      const counts = await commentEmbedCounts(
        params.issueId,
        rows.map((row) => row.publicId),
        shownEntries(readsInternal),
      );
      return rows.map((row) => ({
        ...attachmentDto(row),
        commentCount: counts.get(row.publicId) ?? 0,
        internal: row.internal,
      }));
    },
    {
      params: issueParams,
      workItem: 'read',
      response: { 200: IssueAttachmentListResponse, ...commonErrors },
      detail: {
        summary: 'List attachments',
        description:
          "List an issue's attachments. `commentCount` is the number of comments that embed " +
          'the file; it cannot be deleted while it is above 0.',
        ...mcpTool('list_attachments'),
      },
    },
  )

  // Accepts a multipart form with a single "file" field, stores the bytes in the
  // object store, and records the metadata. Returns the attachment DTO.
  .post(
    '/issues/:issueId/attachments',
    async ({ params, body, set, projectId, user }) => {
      const issueId = params.issueId;
      const internal = await storedInternally(projectId, user, body.internal);
      const file = body.file;
      if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
      if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');

      const filename = safeAttachmentFilename(file.name);
      const contentType = file.type || 'application/octet-stream';
      await assertAttachmentUploadAllowed(projectId, file.size, contentType);

      const key = attachmentObjectKey(projectId, 'attachments', issueId, filename);
      await storeAttachmentObject(key, Buffer.from(await file.arrayBuffer()), contentType);

      let row;
      try {
        row = await createAttachment({
          projectId,
          issueId,
          s3Key: key,
          filename,
          contentType,
          sizeBytes: file.size,
          internal,
        });
      } catch (error) {
        await deleteAttachmentObject(key);
        throw error;
      }
      set.status = 201;
      return attachmentDto(row);
    },
    {
      body: uploadIssueAttachmentBody,
      params: issueParams,
      issueAttachment: 'create',
      response: { 201: AttachmentResponse, ...commonErrors, ...errors(413, 502) },
      detail: { summary: 'Upload an attachment' },
    },
  )

  .post(
    '/issues/:issueId/attachments/import',
    async ({ params, body, set, projectId, user }) => {
      const issueId = params.issueId;
      const internal = await storedInternally(projectId, user, body.internal);
      const filename = safeAttachmentFilename(body.filename);
      const { bytes, contentType } = await readImportedFile(body);
      await assertAttachmentUploadAllowed(projectId, bytes.length, contentType);

      const key = attachmentObjectKey(projectId, 'attachments', issueId, filename);
      await storeAttachmentObject(key, bytes, contentType);

      let row;
      try {
        row = await createAttachment({
          projectId,
          issueId,
          s3Key: key,
          filename,
          contentType,
          sizeBytes: bytes.length,
          internal,
        });
      } catch (error) {
        await deleteAttachmentObject(key);
        throw error;
      }
      set.status = 201;
      return attachmentDto(row);
    },
    {
      params: issueParams,
      body: importAttachmentBody,
      issueAttachment: 'create',
      response: { 201: AttachmentResponse, ...commonErrors, ...errors(413, 502) },
      detail: {
        summary: 'Add an attachment from a URL or base64',
        description:
          'Attach a file to an issue from `url` or `contentBase64`. Over MCP, upload a local ' +
          'file with `create_attachment_upload`.',
        ...mcpTool('add_attachment'),
      },
    },
  )

  .post(
    '/issues/:issueId/attachments/upload-url',
    async ({ params, body, set, projectId, user, request }) => {
      const internal = await storedInternally(projectId, user, body.internal);
      const filename = safeAttachmentFilename(body.filename);
      const contentType = inferAttachmentContentType(filename, body.contentType);
      await assertAttachmentUploadAllowed(projectId, body.sizeBytes ?? 1, contentType);
      const upload = await mintAttachmentUpload({
        target: { kind: 'issue', projectId, issueId: params.issueId, internal },
        userId: requireUser(user).id,
        filename,
        contentType,
        sha256: body.sha256,
        sizeBytes: body.sizeBytes,
        viaMcp: isMcpRequest(request.headers),
      });
      set.status = 201;
      return upload;
    },
    {
      params: issueParams,
      body: createAttachmentUploadBody,
      issueAttachment: 'create',
      response: { 201: AttachmentUploadUrlResponse, ...commonErrors, ...errors(413) },
      detail: {
        summary: 'Create a signed upload URL for an issue attachment',
        description:
          'Create a short-lived, single-use upload URL bound to the file `sha256` to attach a ' +
          'local file without base64. Upload raw file bytes directly with ' +
          '`curl -fsS -T /path/to/file "<uploadUrl>"` (or ' +
          '`curl -fsS --data-binary @/path/to/file "<uploadUrl>"`). The upload returns the ' +
          'created attachment JSON.',
        ...mcpTool('create_attachment_upload'),
      },
    },
  )

  // Swaps the bytes behind an attachment, keeping its publicId and so its URL:
  // an edited image (annotated, cropped) stays the same attachment and every
  // embed of it in a description shows the new version. The old object is
  // dropped, and the raw route serves the new bytes because it revalidates.
  .put(
    '/attachments/:publicId',
    async ({ params, body, projectId }) => {
      const existing = await getAttachmentByPublicId(params.publicId);
      if (!existing) throw new HttpError(404, 'Attachment not found');

      const file = body.file;
      if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
      if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');

      const filename = safeAttachmentFilename(file.name, existing.filename);
      const contentType = file.type || 'application/octet-stream';
      await assertAttachmentUploadAllowed(projectId, file.size, contentType, existing.sizeBytes);

      const key = attachmentObjectKey(projectId, 'attachments', existing.issueId, filename);
      await storeAttachmentObject(key, Buffer.from(await file.arrayBuffer()), contentType);

      let replacement;
      try {
        replacement = await replaceAttachmentContent(params.publicId, projectId, {
          s3Key: key,
          filename,
          contentType,
          sizeBytes: file.size,
        });
        if (!replacement) throw new HttpError(404, 'Attachment not found');
      } catch (error) {
        await deleteAttachmentObject(key);
        throw error;
      }

      // The row already points at the new object, so a failed delete only
      // orphans the old bytes.
      await deleteAttachmentObject(replacement.replacedS3Key);
      return attachmentDto(replacement.attachment);
    },
    {
      body: uploadAttachmentBody,
      attachment: 'edit',
      response: { 200: AttachmentResponse, ...commonErrors, ...errors(413, 502) },
      detail: { summary: "Replace an attachment's file" },
    },
  )

  .delete(
    '/attachments/:publicId',
    async ({ params, projectId, user }) => {
      // A comment is its author's text: deleting the file would leave a broken image in it,
      // and in its copy on a synced repository issue. Editing the comment removes the file
      // there and on the host.
      const existing = await getAttachmentByPublicId(params.publicId);
      if (!existing) throw new HttpError(404, 'Attachment not found');
      const inComments = async (shown?: SQL) =>
        (await commentEmbedCounts(existing.issueId, [existing.publicId], shown)).size > 0;
      const shown = shownEntries(await readsInternalComments(projectId, user));
      if (await inComments(shown))
        throw new HttpError(
          409,
          'The file is in a comment. Remove it from the comment before deleting it.',
        );
      // Only an internal comment holds it, which the person must not learn: the file is gone for
      // them and stays for the readers of that comment.
      if (await inComments()) {
        await hideAttachment(existing);
        await removeAttachmentEmbeds(existing.issueId, existing.publicId);
        return noContent();
      }
      const row = await deleteAttachmentByPublicId(params.publicId);
      if (!row) throw new HttpError(404, 'Attachment not found');
      // Strip any embed of this attachment from the issue description and its
      // markdown field values, so no broken image is left behind.
      await removeAttachmentEmbeds(row.issueId, row.publicId);
      // Row is already gone; a failed object delete only orphans bytes, so don't
      // fail the request over it.
      await deleteAttachmentObject(row.s3Key);
      return noContent();
    },
    {
      attachment: 'delete',
      response: { 204: t.Void(), ...accessErrors, ...errors(409) },
      detail: {
        summary: 'Delete an attachment',
        description:
          'Permanently delete an attachment. Returns 409 while a comment embeds the file: ' +
          'remove it from the comment first.',
        ...mcpTool('delete_attachment'),
      },
    },
  )

  .get('/attachments/view', ({ viewed }) => viewFile(viewed.row, viewed.dto), {
    query: viewAttachmentQuery,
    viewableAttachment: true,
    response: { 200: ViewAttachmentsResponse, ...commonErrors, ...errors(502) },
    detail: {
      summary: 'View an attachment',
      description:
        'Open one attachment of an issue or initiative, by url or id. An image comes back as ' +
        `the image (${VIEWABLE_IMAGES}). Other files come back in \`others\` with their url, ` +
        'plus the full text of a PDF or text file, or the column headers and first rows of a ' +
        '.xlsx, .csv or .docx file. A scanned PDF has no text.',
      ...mcpImageTool('view_attachment'),
    },
  })

  .get(
    '/issues/:issueId/images',
    async ({ params, projectId, user }) =>
      viewAttachments(
        await listAttachments(params.issueId, await readsInternalComments(projectId, user)),
        attachmentDto,
      ),
    {
      params: issueParams,
      workItem: 'read',
      response: { 200: ViewAttachmentsResponse, ...commonErrors },
      detail: {
        summary: 'View the images of an issue',
        description:
          `Show the images attached to an issue: ${VIEWABLE_IMAGES}. ` +
          'Other attachments are returned in `others` with their url.',
        ...mcpImageTool('view_issue_images'),
      },
    },
  )

  // Download/preview URL. Public by default; when storage.requireAttachmentAuth is on,
  // requires work_items read on the issue's project (and internal_comments read for
  // internal files). `?download=1` forces a download instead of inline rendering.
  .get(
    '/attachments/:publicId/raw',
    async ({ params, query, request, user }) => {
      const { requireAttachmentAuth } = await getStorageSettings();
      if (requireAttachmentAuth) requireUser(user);
      const row = await getAttachmentByPublicId(params.publicId);
      const projectId = row && (await getIssueProjectId(row.issueId));
      if (!row || projectId == null) throw new HttpError(404, 'Attachment not found');
      if (requireAttachmentAuth) {
        const project = await assertPermission(projectId, user, 'work_items', 'read');
        assertReachable(project, request);
        if (row.internal && !(await readsInternalComments(projectId, user))) {
          throw new HttpError(404, 'Attachment not found');
        }
      } else if (await inLockedWorkspace(() => Promise.resolve(projectId))) {
        throw new HttpError(404, 'Attachment not found');
      }
      return attachmentObjectResponse({
        s3Key: row.s3Key,
        contentType: row.contentType,
        filename: row.filename,
        request,
        download: query.download != null,
        private: requireAttachmentAuth,
      });
    },
    {
      params: publicIdParams,
      query: rawAttachmentQuery,
      // Returns a raw Response (bytes), so no typed 200 body — Elysia cannot validate
      // a raw Response.
      response: { ...commonErrors },
      detail: { summary: 'Download or preview an attachment' },
    },
  );
