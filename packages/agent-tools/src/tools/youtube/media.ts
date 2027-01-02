import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import { sleep } from '../time';
import { readAnswer, YT_HOST } from './client';

const MAX_REDIRECTS = 5;
const STALLED_MS = 60_000;
// The longest run an instance can allow: an upload that outlives its run reports to nobody.
const MAX_UPLOAD_MS = 60 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_RETRY_AFTER_S = 60;

type Bytes = Uint8Array<ArrayBuffer>;

interface SourceFile {
  body: ReadableStream<Bytes>;
  // The whole file, also when the body starts later in it. Absent when the server does not
  // tell it: Bun, and so this app's own attachment routes, streams a file without its length.
  size?: number;
  contentType: string;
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

// Stops reading once the count is over the limit.
async function countBytes(body: ReadableStream<Bytes>, limit: number): Promise<number> {
  let count = 0;
  for await (const chunk of body) {
    count += chunk.length;
    if (count > limit) break;
  }
  return count;
}

// Closing a connection that has already broken fails, and that must not replace the real error.
async function close(body?: ReadableStream | null): Promise<void> {
  await body?.cancel().catch(() => {});
}

export async function refuseFile(file: SourceFile, message: string): Promise<never> {
  await close(file.body);
  throw new Error(message);
}

// Opens the file at byte `from`. The body is read as it is uploaded, so a video is never held
// in memory. Each hop goes through the SSRF guard again, so a redirect cannot lead to an
// address the first check never saw. An error names only the given URL, and a type only when it
// is one: the agent reads them, and the file server chooses what it sends.
export async function openFile(
  url: string,
  from: number,
  signal: AbortSignal,
): Promise<SourceFile> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await pinnedFetch(current, {
        publicOnly: true,
        ownFiles: hop === 0 ? 'caller' : 'anyone',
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
    if (!res.ok || !res.body) {
      await close(res.body);
      throw new Error(`Could not fetch ${url} (status ${res.status}).`);
    }
    const length = Number(res.headers.get('content-length')) || undefined;
    // A server without range support answers with the whole file.
    const isPart = res.status === 206;
    return {
      body: from && !isPart ? skipBytes(res.body, from) : res.body,
      size: length && isPart ? from + length : length,
      contentType:
        res.headers
          .get('content-type')
          ?.match(/^([\w.+-]{1,60}\/[\w.+-]{1,60})\s*(;|$)/)?.[1]
          ?.toLowerCase() ?? '',
    };
  }
  throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times.`);
}

export interface MediaUpload {
  url: string;
  path: 'videos' | 'thumbnails/set';
  query: Record<string, string>;
  // The metadata sent with the file.
  json?: unknown;
  // The types YouTube takes, and what to call the file when it is none of them.
  accepts: RegExp;
  expected: string;
  maxMb?: number;
}

async function startSession(
  token: string,
  upload: MediaUpload,
  file: { size: number; contentType: string },
): Promise<string> {
  const url = new URL(`${YT_HOST}/upload/youtube/v3/${upload.path}`);
  url.search = new URLSearchParams({ uploadType: 'resumable', ...upload.query }).toString();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(file.size),
      'X-Upload-Content-Type': file.contentType,
    },
    body: upload.json === undefined ? '' : JSON.stringify(upload.json),
  });
  const session = res.headers.get('location');
  if (res.ok && session) return session;
  await readAnswer(res);
  throw new Error('YouTube did not start the upload.');
}

// 308 is an upload that misses bytes. After these 5xx YouTube lets the upload go on.
function isUnfinished(res: Response): boolean {
  return [308, 500, 502, 503, 504].includes(res.status);
}

async function openUpload(
  { url, accepts, expected, maxMb = Infinity }: MediaUpload,
  signal: AbortSignal,
): Promise<{ file: SourceFile; size: number; contentType: string }> {
  const file = await openFile(url, 0, signal);
  let { contentType } = file;
  if (/^$|octet-stream$/.test(contentType)) contentType = 'application/octet-stream';
  // Some servers name JPEG so, and YouTube does not know the name.
  if (contentType === 'image/jpg') contentType = 'image/jpeg';
  if (contentType !== 'application/octet-stream' && !accepts.test(contentType)) {
    return refuseFile(file, `${url} is ${contentType}, not ${expected}.`);
  }
  const maxBytes = maxMb * 1024 * 1024;
  const size = file.size ?? (await countBytes(file.body, maxBytes));
  if (!size) return refuseFile(file, `${url} is empty.`);
  if (size > maxBytes) return refuseFile(file, `${url} is larger than ${maxMb} MB.`);
  // Counting has read the body to its end.
  return { file: file.size ? file : await openFile(url, 0, signal), size, contentType };
}

// YouTube creates the video when the last byte arrives, even if its answer is then lost, so
// after a failure the session is asked how far it got before anything is sent again. That keeps
// a retry from making a second copy.
export async function uploadMedia<T>(token: string, upload: MediaUpload): Promise<T> {
  const signal = AbortSignal.timeout(MAX_UPLOAD_MS);
  const source = await openUpload(upload, signal);
  const { size, contentType } = source;
  let { body } = source.file;
  const session = await startSession(token, upload, { size, contentType }).catch(async (err) => {
    await close(body);
    throw err;
  });

  // No answer at all is an upload to go on with, like a 5xx.
  const put = (headers: Record<string, string>, rest?: ReadableStream<Bytes>) =>
    fetch(session, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, ...headers },
      body: rest ?? '',
      redirect: 'manual',
      signal,
    }).catch(async () => {
      await close(rest);
      return null;
    });

  let from = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await sleep(1000 * 2 ** (attempt - 1));
      const state = await put({ 'Content-Range': `bytes */${size}` });
      if (state && !isUnfinished(state)) return readAnswer<T>(state);
      if (state?.status !== 308) continue;
      const wait = Number(state.headers.get('retry-after')) || 0;
      if (wait) await sleep(Math.min(wait, MAX_RETRY_AFTER_S) * 1000);
      const received = state.headers.get('range')?.match(/-(\d+)$/)?.[1];
      from = received ? Number(received) + 1 : 0;
      // YouTube has the whole file and is not done with it yet.
      if (from >= size) continue;
      const rest = await openFile(upload.url, from, signal);
      if (rest.size && rest.size !== size) {
        return refuseFile(rest, `${upload.url} changed during the upload.`);
      }
      body = rest.body;
    }
    const res = await put(
      {
        'Content-Type': contentType,
        'Content-Length': String(size - from),
        ...(from ? { 'Content-Range': `bytes ${from}-${size - 1}/${size}` } : {}),
      },
      body,
    );
    if (res && !isUnfinished(res)) return readAnswer<T>(res);
  }
  throw new Error('The upload was interrupted and YouTube did not confirm it.');
}
