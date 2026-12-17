import { randomUUID } from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';

// S3-compatible object store (RustFS in the Compose stacks) for attachments — api's issue/chat/document/
// initiative attachments and the worker's imported issue attachments alike. Only
// the file bytes live here; the metadata and object key are rows in whichever
// table owns them (issue_attachment, chat_attachment, ...).
//
// Config comes from env. forcePathStyle is required for RustFS (and most
// self-hosted S3 gateways) because they do not serve virtual-host-style buckets;
// hosted stores that only serve virtual-host-style buckets set
// S3_FORCE_PATH_STYLE=false. region is sent but ignored by RustFS; a value is
// still required by the SDK.
//
// With S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY both empty, the SDK's default
// credential chain signs the requests: AWS_* env vars, an IAM role for a Kubernetes
// service account (IRSA), an ECS task role or an EC2 instance profile.

let cached: { client: S3Client; bucket: string } | null = null;

export function createS3Client(): { client: S3Client; bucket: string } {
  const endpoint = process.env.S3_ENDPOINT;
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket) {
    throw new Error('S3 storage is not configured: set S3_ENDPOINT and S3_BUCKET.');
  }
  if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
    throw new Error(
      'S3 storage is misconfigured: set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither to use the AWS default credential chain.',
    );
  }
  return {
    client: new S3Client({
      endpoint,
      region: process.env.S3_REGION || 'us-east-1',
      ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    }),
    bucket,
  };
}

function getClient(): { client: S3Client; bucket: string } {
  cached ??= createS3Client();
  return cached;
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const { client, bucket } = getClient();
  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }),
  );
}

// Returns a web ReadableStream of the object body so a route can stream it to
// the client without buffering the whole file (matters for video). contentType
// and contentLength fall back to sensible defaults when the object store omits them.
export async function getObject(
  key: string,
): Promise<{ body: ReadableStream; contentType: string; contentLength?: number }> {
  const { client, bucket } = getClient();
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!res.Body) throw new Error(`Object '${key}' has no body`);
  return {
    body: (res.Body as { transformToWebStream: () => ReadableStream }).transformToWebStream(),
    contentType: res.ContentType || 'application/octet-stream',
    contentLength: res.ContentLength,
  };
}

// Reads a whole object into a UTF-8 string. For small text objects (skill
// markdown and references); do not use for large binaries — it buffers fully.
export async function getObjectText(key: string): Promise<string> {
  const { body } = await getObject(key);
  return new Response(body).text();
}

export async function deleteObject(key: string): Promise<void> {
  const { client, bucket } = getClient();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

// Deletes several objects, best-effort (a failed delete only orphans bytes).
export async function deleteObjects(keys: string[]): Promise<void> {
  await Promise.all(
    keys.map((key) =>
      deleteObject(key).catch((err) => {
        console.error(`[storage] failed to delete object ${key}:`, err);
      }),
    ),
  );
}

// Keeps a filename usable as a path segment and free of control characters,
// falling back to a plain default when nothing usable is left.
export function safeAttachmentFilename(input: string, fallback = 'file'): string {
  const basename = input.split(/[\\/]/).pop() ?? '';
  const printable = [...basename]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? '_' : character;
    })
    .join('')
    .trim();
  const filename = printable.slice(-255);
  return filename && filename !== '.' && filename !== '..' ? filename : fallback;
}

// The object key an attachment is stored under: scoped by project and namespace,
// optionally by an owner within it (an issue id, say), and made unique with a
// uuid so re-uploading the same filename never collides with or overwrites
// an earlier version.
export function attachmentObjectKey(
  projectId: number,
  namespace: 'attachments' | 'chat' | 'documents' | 'initiatives',
  ownerId: number | null,
  filename: string,
): string {
  return `projects/${projectId}/${namespace}/${ownedObjectName(ownerId, filename)}`;
}

// The same for an attachment of something that belongs to a workspace and no project:
// an initiative, a Docs page of a team or of the workspace.
export function workspaceAttachmentObjectKey(
  workspaceId: number,
  namespace: 'initiatives' | 'documents',
  ownerId: number,
  filename: string,
): string {
  return `workspaces/${workspaceId}/${namespace}/${ownedObjectName(ownerId, filename)}`;
}

function ownedObjectName(ownerId: number | null, filename: string): string {
  const safeName = safeAttachmentFilename(filename)
    .replace(/[^\w.-]+/g, '_')
    .slice(-100);
  const ownerPath = ownerId === null ? '' : `${ownerId}/`;
  return `${ownerPath}${randomUUID()}-${safeName}`;
}
