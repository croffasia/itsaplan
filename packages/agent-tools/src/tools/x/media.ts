import { pinnedFetch, ResponseTooLargeError, UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '../../types';
import { xRequest } from './client';

// X's limit for an image in a post.
const MAX_IMAGE_MB = 5;
const MAX_REDIRECTS = 5;

// Each hop goes through the SSRF guard again, so a redirect cannot lead to an address
// the first check never saw.
async function download(url: string): Promise<Blob> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await pinnedFetch(current, {
        publicOnly: true,
        timeoutMs: 30_000,
        maxBytes: MAX_IMAGE_MB * 1024 * 1024,
      });
    } catch (err) {
      if (err instanceof UrlNotAllowedError)
        throw new Error(`Cannot fetch ${current}: ${err.message}.`);
      if (err instanceof ResponseTooLargeError)
        throw new Error(`The image ${url} is larger than ${MAX_IMAGE_MB} MB.`);
      throw new Error(`Could not fetch ${current}.`);
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Could not fetch ${current} (status ${res.status}).`);
    return new Blob([await res.arrayBuffer()], { type: res.headers.get('content-type') ?? '' });
  }
  throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times.`);
}

// Returns the media id a post attaches.
export async function uploadImage(credential: ToolConfig, url: string): Promise<string> {
  const form = new FormData();
  form.append('media', await download(url));
  form.append('media_category', 'tweet_image');
  const body = await xRequest<{ id: string }>(credential, 'POST', 'media/upload', { form });
  return String(body.data?.id);
}
