import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '../../types';
import { sleep } from '../time';
import { apiError, authorization, liRequest } from './client';

const MAX_REDIRECTS = 5;
const STALLED_MS = 60_000;
// The longest run an instance can allow: an upload that outlives its run reports to nobody.
const MAX_UPLOAD_MS = 60 * 60_000;
const MAX_ATTEMPTS = 3;

type Bytes = Uint8Array<ArrayBuffer>;

interface SourceFile {
  body: ReadableStream<Bytes>;
  size: number;
}

interface FileKind {
  // The types LinkedIn takes, and what to call the file when it is none of them.
  accepts: RegExp;
  expected: string;
  maxMb: number;
}

const IMAGE: FileKind = {
  accepts: /^image\/(jpe?g|png|gif)$/,
  expected: 'a JPG, PNG or GIF image',
  maxMb: 20,
};
const DOCUMENT: FileKind = {
  accepts:
    /^application\/(pdf|msword|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation))$/,
  expected: 'a PDF, Word or PowerPoint file',
  maxMb: 100,
};
const VIDEO: FileKind = { accepts: /^video\/mp4$/, expected: 'an MP4 video', maxMb: 500 };

// Closing a connection that has already broken fails, and that must not replace the real error.
async function close(body: ReadableStream | null): Promise<void> {
  await body?.cancel().catch(() => {});
}

// Each hop goes through the SSRF guard again, so a redirect cannot lead to an address the
// first check never saw. An error names only the given URL: the agent reads it, and the file
// server chooses where it redirects.
async function openUrl(url: string, signal: AbortSignal, from = 0): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await pinnedFetch(current, {
        publicOnly: true,
        ownFiles: true,
        streamBody: true,
        timeoutMs: STALLED_MS,
        signal,
        headers: { 'accept-encoding': 'identity', ...(from ? { range: `bytes=${from}-` } : {}) },
      });
    } catch (err) {
      if (err instanceof UrlNotAllowedError)
        throw new Error(`Cannot fetch ${url}: ${err.message}.`);
      throw new Error(`Could not fetch ${url}.`);
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await close(res.body);
      current = URL.parse(location, current)?.href ?? '';
      continue;
    }
    if (res.ok && res.body) return res;
    await close(res.body);
    throw new Error(`Could not fetch ${url} (status ${res.status}).`);
  }
  throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times.`);
}

function skipBytes(body: ReadableStream<Bytes>, count: number): ReadableStream<Bytes> {
  let left = count;
  return body.pipeThrough(
    new TransformStream<Bytes, Bytes>({
      transform(chunk, controller) {
        if (chunk.length > left) controller.enqueue(chunk.subarray(left));
        left = Math.max(0, left - chunk.length);
      },
    }),
  );
}

async function openRest(
  url: string,
  signal: AbortSignal,
  from: number,
): Promise<ReadableStream<Bytes>> {
  const res = await openUrl(url, signal, from);
  const body = res.body as ReadableStream<Bytes>;
  // A server without range support answers with the whole file.
  return res.status === 206 ? body : skipBytes(body, from);
}

async function countBytes(body: ReadableStream<Bytes>, limit: number): Promise<number> {
  let count = 0;
  for await (const chunk of body) {
    count += chunk.length;
    if (count > limit) break;
  }
  return count;
}

// The file is sent to LinkedIn as it is read, so it is never held in memory whole. LinkedIn
// has to know its size first, and this app's own attachment routes do not tell it: such a file
// is read once to count it.
async function openFile(url: string, kind: FileKind, signal: AbortSignal): Promise<SourceFile> {
  const res = await openUrl(url, signal);
  const body = res.body as ReadableStream<Bytes>;
  const refuse = async (message: string): Promise<never> => {
    await close(body);
    throw new Error(message);
  };
  const type = res.headers.get('content-type')?.split(';')[0]!.trim().toLowerCase() ?? '';
  if (type && !type.endsWith('octet-stream') && !kind.accepts.test(type)) {
    return refuse(`${url} is not ${kind.expected}.`);
  }
  const maxBytes = kind.maxMb * 1024 * 1024;
  const declaredSize = Number(res.headers.get('content-length'));
  const size = declaredSize || (await countBytes(body, maxBytes));
  if (!size) return refuse(`${url} is empty.`);
  if (size > maxBytes) return refuse(`${url} is larger than ${kind.maxMb} MB.`);
  if (declaredSize) return { body, size };
  return { body: (await openUrl(url, signal)).body as ReadableStream<Bytes>, size };
}

async function uploadWhole(
  credential: ToolConfig,
  owner: string,
  url: string,
  resource: 'image' | 'document',
  kind: FileKind,
  signal: AbortSignal,
): Promise<string> {
  const { body, size } = await openFile(url, kind, signal);
  try {
    const started = await liRequest(credential, 'POST', `${resource}s?action=initializeUpload`, {
      body: { initializeUploadRequest: { owner } },
    });
    const { value } = (await started.json()) as { value: Record<string, string> };
    const res = await fetch(value.uploadUrl!, {
      method: 'PUT',
      headers: {
        ...authorization(credential),
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(size),
      },
      body,
      signal,
    });
    if (!res.ok) throw await apiError(res);
    return value[resource]!;
  } catch (err) {
    await close(body);
    throw err;
  }
}

// The images share one time limit, or a slow file server could hold the post back for hours.
export async function uploadImages(
  credential: ToolConfig,
  owner: string,
  urls: string[],
): Promise<string[]> {
  const signal = AbortSignal.timeout(MAX_UPLOAD_MS);
  const ids: string[] = [];
  for (const url of urls) {
    ids.push(await uploadWhole(credential, owner, url, 'image', IMAGE, signal));
  }
  return ids;
}

export function uploadDocument(
  credential: ToolConfig,
  owner: string,
  url: string,
): Promise<string> {
  const signal = AbortSignal.timeout(MAX_UPLOAD_MS);
  return uploadWhole(credential, owner, url, 'document', DOCUMENT, signal);
}

// Cuts the stream into parts of the given sizes, whatever the size of its own chunks. Nothing
// reads the file while a part is sent, and a connection that waits too long is dropped: the
// file is then opened again at the first byte not read yet, once for each part.
async function* readParts(
  body: ReadableStream<Bytes>,
  sizes: number[],
  reopen: (from: number) => Promise<ReadableStream<Bytes>>,
): AsyncGenerator<Bytes> {
  let reader = body.getReader();
  let received = 0;
  let rest: Bytes = new Uint8Array();
  try {
    for (const size of sizes) {
      const part = new Uint8Array(size);
      let filled = 0;
      let reopened = false;
      while (filled < size) {
        if (!rest.length) {
          const chunk = await reader.read().catch((err) => {
            if (reopened) throw err;
            return null;
          });
          if (!chunk) {
            reopened = true;
            reader = (await reopen(received)).getReader();
            continue;
          }
          if (chunk.done) throw new Error('The video ended before its last byte.');
          rest = chunk.value;
          received += rest.length;
        }
        const taken = rest.subarray(0, size - filled);
        part.set(taken, filled);
        filled += taken.length;
        rest = rest.subarray(taken.length);
      }
      yield part;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// The address of a part is signed, and LinkedIn refuses a token with it.
async function putPart(url: string, part: Bytes, signal: AbortSignal): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: part,
      signal,
    }).catch(() => null);
    const id = res?.ok && res.headers.get('etag');
    if (id) return id;
    if (signal.aborted || attempt === MAX_ATTEMPTS || (res && res.status < 500)) {
      throw res ? await apiError(res) : new Error('The upload to LinkedIn was interrupted.');
    }
    await sleep(1000 * 2 ** (attempt - 1));
  }
}

interface VideoUpload {
  video: string;
  uploadToken: string;
  uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[];
}

export async function uploadVideo(
  credential: ToolConfig,
  owner: string,
  url: string,
): Promise<string> {
  const signal = AbortSignal.timeout(MAX_UPLOAD_MS);
  const { body, size } = await openFile(url, VIDEO, signal);
  try {
    const started = await liRequest(credential, 'POST', 'videos?action=initializeUpload', {
      body: {
        initializeUploadRequest: {
          owner,
          fileSizeBytes: size,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      },
    });
    const { video, uploadToken, uploadInstructions } = (
      (await started.json()) as { value: VideoUpload }
    ).value;
    const sizes = uploadInstructions.map((part) => part.lastByte - part.firstByte + 1);
    const uploadedPartIds: string[] = [];
    const reopen = (from: number) => openRest(url, signal, from);
    for await (const part of readParts(body, sizes, reopen)) {
      const { uploadUrl } = uploadInstructions[uploadedPartIds.length]!;
      uploadedPartIds.push(await putPart(uploadUrl, part, signal));
    }
    await liRequest(credential, 'POST', 'videos?action=finalizeUpload', {
      body: { finalizeUploadRequest: { video, uploadToken, uploadedPartIds } },
    });
    return video;
  } catch (err) {
    await close(body);
    throw err;
  }
}
