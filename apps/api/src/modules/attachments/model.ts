import { t } from 'elysia';

// Wire shape produced by attachmentDto (see the controller for what it omits).
export const AttachmentResponse = t.Object({
  id: t.String(),
  filename: t.String(),
  contentType: t.String(),
  sizeBytes: t.Number(),
  createdAt: t.String(),
  url: t.String(),
});

export const AttachmentListResponse = t.Array(AttachmentResponse);

// `commentCount`: the comments that embed the file. It cannot be deleted while it is above 0.
export const IssueAttachmentListResponse = t.Array(
  t.Composite([
    AttachmentResponse,
    t.Object({
      commentCount: t.Number(),
      internal: t.Boolean({ description: 'Only the readers of internal comments see the file.' }),
    }),
  ]),
);

// What a readable file holds: a parsed table for a spreadsheet or document, the full
// text for a text file, a PDF or a document without a table.
export const AttachmentContent = t.Object({
  table: t.Optional(
    t.Object({
      headers: t.Array(t.String()),
      sampleRows: t.Array(t.Array(t.String())),
      totalRows: t.Number(),
    }),
  ),
  text: t.Optional(t.String()),
});

// `others` are the attachments not returned as an image, each with the url to fetch it.
// view_attachment also reads the content of the one it opens.
export const ViewAttachmentsResponse = t.Object({
  images: t.Array(
    t.Object({
      id: t.String(),
      filename: t.String(),
      contentType: t.String(),
      data: t.String({ description: 'The bytes, base64-encoded.' }),
    }),
  ),
  others: t.Array(t.Composite([AttachmentResponse, AttachmentContent])),
});

export const viewAttachmentQuery = t.Object({
  attachment: t.String({ description: 'Attachment url or id.' }),
});

export const issueParams = t.Object({ issueId: t.Numeric() });

// The public id is a UUID column. Validating its format here turns a malformed id
// into a 400 instead of letting it reach Postgres and surface as a 500.
export const publicIdParams = t.Object({ publicId: t.String({ format: 'uuid' }) });

export const uploadAttachmentBody = t.Object({ file: t.File() });

const internalOptions = {
  description:
    'Show the file only to the people who read internal comments, for a file of an internal ' +
    'comment. A comment for everyone or a description that embeds it opens it to everyone. ' +
    'Left out, it is true in a run an internal comment started and false otherwise.',
};

export const uploadIssueAttachmentBody = t.Object({
  file: t.File(),
  internal: t.Optional(t.BooleanString(internalOptions)),
});

export const importAttachmentBody = t.Object({
  filename: t.String({ minLength: 1 }),
  url: t.Optional(t.String()),
  contentBase64: t.Optional(t.String()),
  contentType: t.Optional(t.String()),
  internal: t.Optional(t.Boolean(internalOptions)),
});

export const rawAttachmentQuery = t.Object({ download: t.Optional(t.String()) });

export const createAttachmentUploadBody = t.Object({
  filename: t.String({ minLength: 1, description: 'Original file name, e.g. "screenshot.png".' }),
  sha256: t.String({
    pattern: '^[0-9a-fA-F]{64}$',
    description: 'Hex SHA-256 digest of the file bytes (64 hex characters).',
  }),
  contentType: t.Optional(
    t.String({
      minLength: 1,
      description: 'MIME type (e.g. "image/png"). Inferred from filename extension if omitted.',
    }),
  ),
  sizeBytes: t.Optional(
    t.Integer({
      minimum: 1,
      description:
        'Exact file size in bytes. Validated upfront against instance limits and quotas, and enforced on upload.',
    }),
  ),
  internal: t.Optional(t.Boolean(internalOptions)),
});

export const AttachmentUploadUrlResponse = t.Object({
  uploadUrl: t.String({
    description:
      'Short-lived, single-use upload URL. Upload raw file bytes directly with `curl -fsS -T <path> "<uploadUrl>"` or `curl -fsS --data-binary @<path> "<uploadUrl>"`. The upload returns the created attachment JSON.',
  }),
  method: t.String({ description: 'Preferred HTTP method ("PUT"; "POST" is also accepted).' }),
  expiresAt: t.String({ description: 'ISO-8601 timestamp when uploadUrl expires.' }),
  maxBytes: t.Integer({ description: 'Maximum accepted file size in bytes.' }),
  filename: t.String({ description: 'Sanitized filename that will be stored.' }),
  contentType: t.String({ description: 'Resolved MIME type that will be stored.' }),
});

export const uploadTokenParams = t.Object({ token: t.String({ minLength: 1, maxLength: 4096 }) });
