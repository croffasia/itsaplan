import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { isAccountDeactivated } from '@repo/auth';
import { db, getStorageSettings, MB, user as users } from '@repo/db';
import { assertPermission, assertWritable } from '#shared/access';
import type { SessionUser } from '#shared/auth-context';
import { HttpError, errorAnswer } from '#shared/lib';
import { errors } from '#shared/responses';
import { getIssueProjectId } from '#modules/issues/service';
import { assertInitiativeAction, getInitiativeOwner } from '#modules/initiatives/access';
import { createInitiativeAttachment } from '#modules/initiatives/attachments';
import {
  assertDocumentAssetUploadTarget,
  documentAssetPath,
  storeDocumentAsset,
} from '#modules/documents/service';
import { requireSpaceAccess } from '#modules/documents/space';
import { pdfToMarkdown } from '#modules/chat-attachments/pdf';
import { createChatAttachment } from '#modules/chat-attachments/service';
import { uploadTokenParams } from './model';
import { createAttachment } from './service';
import {
  assertAttachmentFileAllowed,
  assertAttachmentUploadAllowed,
  assertInitiativeStorageCapacity,
  attachmentObjectKey,
  deleteAttachmentObject,
  storeAttachmentObject,
  workspaceAttachmentObjectKey,
} from './storage';
import { readRawUploadBytes, verifyAndClaimUploadToken } from './uploads';

async function receiveUpload({
  params,
  request,
  set,
}: {
  params: { token: string };
  request: Request;
  set: { status?: number | string };
}) {
  const ticket = verifyAndClaimUploadToken(params.token);

  const account = (await db.query.user.findFirst({
    where: eq(users.id, ticket.userId),
  })) as SessionUser | undefined;
  if (!account || isAccountDeactivated(account)) {
    throw new HttpError(401, 'This account is deactivated');
  }

  const { maxAttachmentMb } = await getStorageSettings();
  const effectiveMaxBytes = Math.min(ticket.maxBytes, maxAttachmentMb * MB);

  if (ticket.target.kind === 'issue') {
    const { projectId, issueId } = ticket.target;
    if ((await getIssueProjectId(issueId)) !== projectId) {
      throw new HttpError(404, 'Issue not found');
    }
    const project = await assertPermission(projectId, account, 'work_items', 'edit');
    assertWritable(project, 'POST');

    const bytes = await readRawUploadBytes(request, effectiveMaxBytes, ticket.expectedSizeBytes);
    await assertAttachmentUploadAllowed(projectId, bytes.length, ticket.contentType);
    const key = attachmentObjectKey(projectId, 'attachments', issueId, ticket.filename);
    await storeAttachmentObject(key, bytes, ticket.contentType);

    let row;
    try {
      row = await createAttachment({
        projectId,
        issueId,
        s3Key: key,
        filename: ticket.filename,
        contentType: ticket.contentType,
        sizeBytes: bytes.length,
      });
    } catch (error) {
      await deleteAttachmentObject(key);
      throw error;
    }
    set.status = 201;
    return {
      id: row.publicId,
      filename: row.filename,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt,
      url: `/attachments/${row.publicId}/raw`,
    };
  }

  if (ticket.target.kind === 'initiative') {
    const { workspaceId, initiativeId } = ticket.target;
    const owner = await getInitiativeOwner(initiativeId);
    if (!owner || owner.workspaceId !== workspaceId) {
      throw new HttpError(404, 'Initiative not found');
    }
    await assertInitiativeAction(owner, account, 'edit', request, 'Initiative not found');

    const bytes = await readRawUploadBytes(request, effectiveMaxBytes, ticket.expectedSizeBytes);
    await assertAttachmentFileAllowed(bytes.length, ticket.contentType);
    await assertInitiativeStorageCapacity(owner.workspaceId, bytes.length);
    const key = workspaceAttachmentObjectKey(
      owner.workspaceId,
      'initiatives',
      initiativeId,
      ticket.filename,
    );
    await storeAttachmentObject(key, bytes, ticket.contentType);

    let row;
    try {
      row = await createInitiativeAttachment({
        workspaceId: owner.workspaceId,
        initiativeId,
        s3Key: key,
        filename: ticket.filename,
        contentType: ticket.contentType,
        sizeBytes: bytes.length,
      });
    } catch (error) {
      await deleteAttachmentObject(key);
      throw error;
    }
    set.status = 201;
    return {
      id: row.publicId,
      filename: row.filename,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt,
      url: `/initiative-attachments/${row.publicId}/raw`,
    };
  }

  if (ticket.target.kind === 'document') {
    const { space, documentId } = ticket.target;
    await requireSpaceAccess(space, account, 'edit', request);
    if (!(await assertDocumentAssetUploadTarget(space, documentId, account.id))) {
      throw new HttpError(404, 'Document not found');
    }

    const bytes = await readRawUploadBytes(request, effectiveMaxBytes, ticket.expectedSizeBytes);
    const asset = await storeDocumentAsset({
      space,
      documentId,
      userId: account.id,
      filename: ticket.filename,
      contentType: ticket.contentType,
      bytes,
    });
    const url = documentAssetPath(documentId, asset.publicId);
    set.status = 201;
    return {
      id: asset.publicId,
      filename: asset.filename,
      contentType: asset.contentType,
      sizeBytes: asset.sizeBytes,
      uploadedByUserId: asset.uploadedByUserId,
      createdAt: asset.createdAt,
      url,
      embedUrl: `/protected-media${url}`,
    };
  }

  const { projectId } = ticket.target;
  const project = await assertPermission(projectId, account, 'ai_agents', 'read');
  assertWritable(project, 'POST');

  const bytes = await readRawUploadBytes(request, effectiveMaxBytes, ticket.expectedSizeBytes);
  let filename = ticket.filename;
  let contentType = ticket.contentType;
  await assertAttachmentUploadAllowed(projectId, bytes.length, contentType);

  let content = bytes;
  if (/\.pdf$/i.test(filename) || contentType === 'application/pdf') {
    content = Buffer.from(await pdfToMarkdown(bytes), 'utf8');
    filename = filename.replace(/\.pdf$/i, '') + '.md';
    contentType = 'text/markdown';
    await assertAttachmentUploadAllowed(projectId, content.length, contentType);
  }

  const key = attachmentObjectKey(projectId, 'chat', null, filename);
  await storeAttachmentObject(key, content, contentType);

  let row;
  try {
    row = await createChatAttachment({
      projectId,
      uploadedByUserId: account.id,
      s3Key: key,
      filename,
      contentType,
      sizeBytes: content.length,
    });
  } catch (error) {
    await deleteAttachmentObject(key);
    throw error;
  }
  set.status = 201;
  return {
    id: row.publicId,
    filename: row.filename,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt,
    url: `/chat-attachments/${row.publicId}/raw`,
  };
}

const options = {
  // Accept raw binary bodies without JSON or urlencoded parsing (curl --data-binary
  // defaults to application/x-www-form-urlencoded).
  parse: 'none' as const,
  params: uploadTokenParams,
  response: { ...errors(400, 401, 403, 404, 409, 410, 413, 502, 503) },
  detail: {
    summary: 'Upload attachment bytes using a signed single-use URL',
    description:
      'Accepts raw file bytes over PUT or POST using the short-lived, single-use URL returned ' +
      'by create_attachment_upload, create_initiative_attachment_upload, ' +
      'create_document_asset_upload, or create_chat_attachment_upload.',
  },
};

export const attachmentUploadReceiverRoutes = new Elysia({
  name: 'attachment-upload-receiver',
  detail: { tags: ['Attachments'] },
})
  .onError(({ code, error, set }) => {
    const answer = errorAnswer(code, error);
    if (answer.status === 500) console.error('[attachment-upload] unhandled error:', error);
    if (error instanceof HttpError && error.headers) Object.assign(set.headers, error.headers);
    set.status = answer.status;
    return answer.body;
  })
  .put('/attachment-uploads/:token', receiveUpload, options)
  .post('/attachment-uploads/:token', receiveUpload, options);
